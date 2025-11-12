# Importar FastAPI para la API y spacy para el NLP
from fastapi import FastAPI
import spacy

# Crear una instancia de la aplicación FastAPI para el servicio extractor
app = FastAPI(
    title="GenDocArchi - Extractor Service",
    description="Microservicio para extraer entidades nombradas de texto usando spaCy.",
    version="1.0.0",
)

# --- Carga del Modelo de spaCy ---
# El modelo se carga una sola vez al iniciar el servicio para mayor eficiencia.
# Esto evita tener que cargarlo en cada petición, lo cual sería muy lento.
# NOTA: Actualmente carga el modelo base en español. En el futuro, la ruta apuntará
# al modelo personalizado que entrenemos (ej. "/app/model/model-best").
nlp = spacy.load("es_core_news_lg")


# Endpoint de Health Check para verificar que el servicio está activo.
@app.get("/", tags=["Health Check"])
async def root():
    """
    Endpoint raíz para verificar que el servicio extractor está funcionando.
    """
    return {"status": "ok", "message": "Extractor service is running"}


# Endpoint principal para la extracción de entidades.
@app.post("/extract", tags=["Entity Extraction"])
async def extract_entities(data: dict):
    """
    Recibe un JSON con un campo "text" y devuelve una lista de entidades encontradas.
    """
    # Extraer el texto del cuerpo de la petición. Proporcionar un string vacío como default.
    text_to_analyze = data.get("text", "")
    
    # Procesar el texto con el modelo de spaCy cargado
    doc = nlp(text_to_analyze)
    
    # Crear una lista de diccionarios con las entidades encontradas
    # Cada entidad contiene el texto y su etiqueta (ej. "Azure Blob Storage", "SERVICIO_AZURE")
    entities = [
        {"text": ent.text, "label": ent.label_}
        for ent in doc.ents
    ]
    
    # Simulación de respuesta para propósitos de desarrollo inicial.
    # Si el modelo base no encuentra nada, devolvemos un ejemplo para que el backend pueda seguir.
    if not entities and text_to_analyze: # Solo simula si hay texto pero no se encontraron entidades
        return {"entities": [
            {"text": "Azure Blob Storage", "label": "SERVICIO_AZURE"},
            {"text": "200ms de latencia", "label": "RESTRICCION"}
        ]}

    # Devolver las entidades encontradas en formato JSON
    return {"entities": entities}