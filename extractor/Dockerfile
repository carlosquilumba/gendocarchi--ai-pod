# Usar una imagen base de Python
FROM python:3.11-slim

# Establecer el directorio de trabajo
WORKDIR /app

# Copiar el archivo de dependencias
COPY requirements.txt requirements.txt

# Instalar las dependencias de Python
RUN pip install --no-cache-dir -r requirements.txt

# Descargar el modelo de lenguaje de spaCy para español
RUN python -m spacy download es_core_news_lg

# Copiar todo el código de la aplicación
COPY . .

# Exponer el puerto en el que correrá la aplicación dentro del contenedor
EXPOSE 8000

# Comando para correr la aplicación con Uvicorn
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
