# Importaciones necesarias de FastAPI y otras librerías
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from minio import Minio
from minio.error import S3Error
import os
from dotenv import load_dotenv
import requests # Para hacer llamadas HTTP al servicio extractor
import io # Para manejar streams de archivos
import yaml # Para leer archivos YAML de prompts
import datetime # Para generar URLs presignadas
import re
import time
import asyncio
import hashlib
import json as _json
from pypdf import PdfReader
from docx import Document
from jinja2 import Environment, FileSystemLoader, Undefined

# Cargar las variables de entorno del archivo .env
load_dotenv()

# --- CONFIGURACIÓN DE SERVICIOS ---

# Cliente MinIO
minio_client = Minio(
    "minio:9000",
    access_key=os.getenv("MINIO_ROOT_USER"),
    secret_key=os.getenv("MINIO_ROOT_PASSWORD"),
    secure=False 
)

# Proveedor de IA
AI_PROVIDER = os.getenv("AI_PROVIDER", "azure").lower()

# Configuración Ollama
OLLAMA_ENABLED = AI_PROVIDER == "ollama"
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "deepseek-coder:6.7b")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://ollama:11434")

# Configuración Azure OpenAI
AZURE_ENABLED = all([
    os.getenv("AZURE_OPENAI_ENDPOINT"),
    os.getenv("AZURE_OPENAI_API_KEY"),
    os.getenv("AZURE_OPENAI_DEPLOYMENT_NAME"),
])
AZURE_OPENAI_ENDPOINT = os.getenv("AZURE_OPENAI_ENDPOINT")
AZURE_OPENAI_API_KEY = os.getenv("AZURE_OPENAI_API_KEY")
AZURE_OPENAI_DEPLOYMENT_NAME = os.getenv("AZURE_OPENAI_DEPLOYMENT_NAME")
AZURE_OPENAI_API_VERSION = os.getenv("AZURE_OPENAI_API_VERSION", "2024-02-15-preview")

# Resumen de proveedores al iniciar
print(
    f"| AI Providers | requested=\"{AI_PROVIDER}\" "
    f"azure={'ON' if AZURE_ENABLED else 'OFF'} "
    f"ollama={'ON' if OLLAMA_ENABLED else 'OFF'} |"
)

# --- APLICACIÓN FASTAPI ---
app = FastAPI(
    title="GenDocArchi - Backend API",
    description="Orquesta la generación de documentos de arquitectura usando IA.",
    version="1.0.0",
)

# CORS: parse env and set sensible localhost defaults
_cors_env = (os.getenv("CORS_ORIGINS", "") or "").strip()
_cors_list = [o.strip() for o in _cors_env.split(",") if o.strip()]
if not _cors_list:
    _cors_list = [
        "http://localhost",
        "http://localhost:5173",
        "http://localhost:8081",
        "http://127.0.0.1",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8081",
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_list,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- DEFINICIÓN DE PROMPTS ---
PROMPT_SECTIONS = {
    "agentesia": [
        {"name": "batch_intro", "path": "prompts/agentes_ia/batch_01_intro.yaml"},
        {"name": "batch_negocio", "path": "prompts/agentes_ia/batch_02_negocio.yaml"},
        {"name": "batch_aplicaciones", "path": "prompts/agentes_ia/batch_03_aplicaciones.yaml"},
        {"name": "batch_datos", "path": "prompts/agentes_ia/batch_04_datos.yaml"},
        {"name": "batch_redes", "path": "prompts/agentes_ia/batch_05_redes.yaml"},
        {"name": "batch_tecnologia", "path": "prompts/agentes_ia/batch_06_tecnologia.yaml"},
        {"name": "batch_final", "path": "prompts/agentes_ia/batch_07_final.yaml"},
    ],
}

# --- FUNCIONES AUXILIARES ---

def _extract_text_from_bytes(filename: str, raw_bytes: bytes) -> str:
    name_lower = filename.lower()
    if name_lower.endswith('.pdf'):
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            return "\n".join(page.extract_text() or '' for page in reader.pages).strip()
        except Exception: return ''
    return ''

async def get_file_content_from_minio(filename: str, bucket_name: str = "documents") -> str:
    try:
        response = minio_client.get_object(bucket_name, filename)
        raw_bytes = response.read()
        return _extract_text_from_bytes(filename, raw_bytes)
    except S3Error as exc:
        raise HTTPException(status_code=404, detail=f"Archivo {filename} no encontrado en MinIO: {exc}")
    finally:
        response.close()
        response.release_conn()

async def call_extractor_service(text: str) -> list:
    extractor_url = "http://extractor:8000/extract"
    try:
        response = requests.post(extractor_url, json={"text": text}, timeout=120)
        response.raise_for_status()
        return response.json().get("entities", [])
    except requests.exceptions.RequestException as exc:
        raise HTTPException(status_code=500, detail=f"Error al conectar con el extractor: {exc}")

def load_prompt_from_yaml(prompt_path: str) -> str:
    try:
        full_path = os.path.join(os.getcwd(), prompt_path)
        with open(full_path, 'r', encoding='utf-8') as file:
            return yaml.safe_load(file).get("prompt", "")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al leer prompt {prompt_path}: {e}")

def _strip_code_fences(text: str) -> str:
    return re.sub(r"^(```[a-zA-Z0-9_-]*\n)|(```$)", "", text.strip())

def _maybe_parse_yaml(text: str):
    try:
        return yaml.safe_load(_strip_code_fences(text))
    except Exception:
        return None

def _build_docxtpl_context(project_id: str, project_type: str, structured_sections: dict, generated_sections: dict) -> dict:
    context = {
        "title": f"Documento de Arquitectura para {project_id}",
        "project_type": project_type,
        "nombreArquitecto": os.getenv("AUTHOR_NAME", "Arquitecto de Soluciones"),
        "fechaDocumento": datetime.date.today().isoformat(),
        "nombreCliente": os.getenv("CLIENT_NAME", ""),
        "nombreProyecto": os.getenv("PROJECT_NAME", project_id),
        "sections": [
            {"title": name.replace("_", " ").title(), "content": content}
            for name, content in generated_sections.items()
        ],
    }
    context.update(structured_sections)
    return context

def azure_chat_complete(messages: list) -> str:
    if not AZURE_ENABLED: raise HTTPException(status_code=500, detail="Azure OpenAI no está configurado.")
    url = f"{AZURE_OPENAI_ENDPOINT.rstrip('/')}/openai/deployments/{AZURE_OPENAI_DEPLOYMENT_NAME}/chat/completions?api-version={AZURE_OPENAI_API_VERSION}"
    headers = {"api-key": AZURE_OPENAI_API_KEY, "Content-Type": "application/json"}
    payload = {"messages": messages, "temperature": 0.2, "max_tokens": 2000, "stream": False}
    try:
        resp = requests.post(url, headers=headers, json=payload, timeout=180)
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"].strip()
    except requests.exceptions.RequestException as exc:
        raise HTTPException(status_code=500, detail=f"Error de Azure OpenAI: {exc}")

def ollama_chat_complete(messages: list) -> str:
    url = f"{OLLAMA_BASE_URL.rstrip('/')}/api/chat"
    payload = {"model": OLLAMA_MODEL, "messages": messages, "stream": False}
    try:
        print(f"[AI] Ollama request | model={OLLAMA_MODEL}")
        resp = requests.post(url, json=payload, timeout=600) 
        resp.raise_for_status()
        content = resp.json().get("message", {}).get("content", "").strip()
        if not content: raise HTTPException(status_code=500, detail="Respuesta de Ollama vacía.")
        return content
    except requests.exceptions.RequestException as exc:
        raise HTTPException(status_code=500, detail=f"Error al conectar con Ollama en {url}: {exc}")

# --- ENDPOINTS DE LA API ---

class GenerateRequest(BaseModel):
    project_id: str
    project_type: str

@app.post("/upload", tags=["Files"])
async def upload_file(file: UploadFile = File(...)):
    bucket_name = "documents"
    try:
        if not minio_client.bucket_exists(bucket_name):
            minio_client.make_bucket(bucket_name)
    except S3Error as exc:
        raise HTTPException(status_code=500, detail=f"No se pudo validar/crear el bucket '{bucket_name}': {exc}")

    try:
        file_bytes = await file.read()
        size = len(file_bytes)
        print(f"[UPLOAD] Recibido | name={file.filename} size={size} bytes")
        minio_client.put_object(
            bucket_name,
            file.filename,
            io.BytesIO(file_bytes),
            size,
            content_type=file.content_type or "application/octet-stream",
        )
        url = minio_client.presigned_get_object(bucket_name, file.filename, expires=datetime.timedelta(hours=12))
        print(f"[UPLOAD] Guardado en MinIO | bucket={bucket_name} object={file.filename}")
        return {"filename": file.filename, "bucket": bucket_name, "url": url, "size": size}
    except S3Error as exc:
        raise HTTPException(status_code=500, detail=f"Error al subir a MinIO: {exc}")

@app.post("/generate", tags=["AI Generation"])
async def generate_document(req: GenerateRequest):
    print("--- NUEVA VERSIÓN DE PRUEBA (CORREGIDA) ---")
    project_id = req.project_id
    project_type = req.project_type
    print(f"[STEP 0] Inicio | project_id={project_id} type={project_type} provider={AI_PROVIDER}")

    # Pasos 1 y 2
    print(f"[STEP 1] MinIO | leyendo propuesta -> {project_id}")
    propuesta_content = await get_file_content_from_minio(project_id)
    print(f"[STEP 1] MinIO | bytes convertidos a texto | len={len(propuesta_content or '')}")
    
    print("[STEP 2] Extractor | POST /extract")
    extracted_entities = await call_extractor_service(propuesta_content)
    print(f"[STEP 2] Extractor | ok | entities={len(extracted_entities or [])}")

    # Paso 3
    generated_sections = {}
    structured_sections = {}
    persona_prompt = "Eres un Arquitecto de Soluciones de Microsoft con 15 años de experiencia..."
    sections_to_generate = PROMPT_SECTIONS.get(project_type, [])

    for config in sections_to_generate:
        section_name = config["name"]
        print(f"[STEP 3] IA | Procesando sección -> {section_name}")
        try:
            base_prompt = load_prompt_from_yaml(config["path"])
            full_prompt = f'{persona_prompt}\n\n<contexto>\nPropuesta: {propuesta_content}\nEntidades Clave: {extracted_entities}\n</contexto>\n\n<tarea>\n{base_prompt}\n</tarea>'
            messages = [{"role": "system", "content": persona_prompt}, {"role": "user", "content": full_prompt}]

            content = ""
            if AI_PROVIDER == "ollama":
                content = ollama_chat_complete(messages)
            elif AI_PROVIDER == "azure":
                content = azure_chat_complete(messages)
            else:
                content = "Error: AI_PROVIDER no configurado correctamente."

            generated_sections[section_name] = content
            parsed = _maybe_parse_yaml(content)
            if isinstance(parsed, dict):
                structured_sections.update(parsed)

        except HTTPException as e:
            generated_sections[section_name] = f"Error al generar sección {section_name}: {e.detail}"
        
        await asyncio.sleep(0.5)

    # Paso 4
    print("[STEP 4] DEBUG | Construyendo y devolviendo contexto JSON final.")
    final_context = _build_docxtpl_context(project_id, project_type, structured_sections, generated_sections)
    
    print("\n--- INICIO JSON CONTEXT DUMP (FINAL) ---\n")
    print(_json.dumps(final_context, indent=2, ensure_ascii=False, default=str))
    print("--- FIN JSON CONTEXT DUMP (FINAL) ---\n")
    
    return final_context