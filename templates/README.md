# Directorio de Plantillas de Documentos

En este directorio se deben almacenar las plantillas de documentos base que el agente utilizará para generar los artefactos finales.

## `plantilla_arquitectura_v1.0.docx`

Este es el archivo principal. Debe ser un documento de Word (`.docx`) que contenga el esqueleto del documento de arquitectura.

### Formato con Jinja2

El contenido del documento será insertado por el backend usando el motor de plantillas **Jinja2**. Por lo tanto, el archivo `.docx` debe contener marcadores de posición (placeholders) con la sintaxis de Jinja2.

**Ejemplo de contenido en el `.docx`:**

---

### 1. Introducción y Objetivos

{{ introduccion }}

---

### 2. Arquitectura de Negocio

{{ arquitectura_negocio }}

---


El backend reemplazará `{{ introduccion }}` y `{{ arquitectura_negocio }}` con el texto generado por la IA para cada sección.
