import React, { useState, useEffect, useRef } from 'react';

// Componente reutilizable para el ícono de carga (spinner)
const Spinner = () => (
  <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
  </svg>
);

// Componente reutilizable para la zona de carga de archivos
const UploadDropzone = ({ icon, title, subtitle, file, fileType, onFileChange }) => {
  const fileInputRef = useRef(null);

  // Permite abrir el selector de archivos al hacer clic en cualquier parte del dropzone
  const handleZoneClick = () => {
    fileInputRef.current.click();
  };

  return (
    <div className="upload-dropzone p-6 rounded-xl flex flex-col items-center text-center cursor-pointer border-2 border-dashed border-gray-300 hover:border-globant-green hover:bg-lime-50 transition-all" onClick={handleZoneClick}>
      {icon}
      <p className="font-semibold text-gray-800">{title}</p>
      <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
      <input type="file" ref={fileInputRef} onChange={(e) => onFileChange(e, fileType)} className="hidden" accept=".docx,.pdf,.txt" />
      <label onClick={(e) => e.stopPropagation()} className="mt-4 text-sm font-medium px-4 py-2 bg-accent-blue text-white rounded-full hover:bg-blue-600 transition duration-150 cursor-pointer">
        Seleccionar Archivo
      </label>
      <p className={`text-sm mt-2 font-medium ${file ? 'text-globant-green' : 'text-gray-700'}`}>
        {file ? `Cargado: ${file.name}` : 'Estado: Pendiente'}
      </p>
    </div>
  );
};

// Componente principal de la aplicación
function App() {
  // --- ESTADO DE LA APLICACIÓN ---
  // Se utiliza el hook `useState` de React para gestionar todo el estado de la UI.
  const [currentStep, setCurrentStep] = useState(1); // Controla el paso actual del wizard (1, 2, o 3)
  const [files, setFiles] = useState({ propuesta: null, especificacion: null }); // Almacena los archivos subidos
  const [projectType, setProjectType] = useState(''); // Almacena el tipo de proyecto seleccionado
  const [isLoading, setIsLoading] = useState(false); // Controla la visibilidad del spinner de carga
  const [message, setMessage] = useState({ text: '', type: '' }); // Gestiona los mensajes de notificación al usuario
  const [results, setResults] = useState(null); // Almacena los resultados de la generación (URLs de descarga)
  // Metadatos de portada
  const [cover, setCover] = useState({ nombreCliente: '', nombreProyecto: '', nombreArquitecto: '', fechaDocumento: '' });

  // --- LÓGICA DE NEGOCIO Y EFECTOS ---

  // El avance al paso 2 solo requiere el archivo de propuesta.
  const canGoToStep2 = files.propuesta;
  // La generación requiere la propuesta y la selección de un tipo de proyecto.
  const canGenerate = files.propuesta && projectType;

  // Efecto para ocultar los mensajes de notificación después de 5 segundos
  useEffect(() => {
    if (message.text) {
      const timer = setTimeout(() => setMessage({ text: '', type: '' }), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);

  // Manejador para cuando el usuario selecciona un archivo
  const handleFileChange = (e, fileType) => {
    const file = e.target.files[0];
    if (file) {
      setFiles(prev => ({ ...prev, [fileType]: file }));
      // Una vez seleccionado el archivo, se sube inmediatamente.
      handleFileUpload(file);
    }
  };

  // Función para mostrar notificaciones en la UI
  const showMessageUI = (text, type) => {
    setMessage({ text, type });
  };

  // --- LLAMADAS REALES A LA API ---

  // Sube un archivo al backend cuando es seleccionado
  const handleFileUpload = async (file) => {
    const formData = new FormData();
    formData.append('file', file);

    showMessageUI(`🚀 Subiendo ${file.name}...`, 'info');

    try {
      const response = await fetch('http://localhost:8080/upload', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`Error del servidor: ${response.statusText}`);
      }

      const result = await response.json();
      showMessageUI(`✅ ${result.message}`, 'success');

    } catch (error) {
      console.error("Error al subir el archivo:", error);
      showMessageUI(`❌ Error al subir ${file.name}.`, 'error');
    }
  };

  const handleGeneration = async () => {
    if (!canGenerate) {
      showMessageUI('Error: Faltan archivos o tipo de proyecto.', 'error');
      return;
    }
    setIsLoading(true);
    showMessageUI('', ''); // Limpiar mensajes anteriores
    
    try {
      const payload = {
        project_id: files.propuesta.name,
        project_type: projectType,
      };
      if (cover.nombreCliente) payload.nombreCliente = cover.nombreCliente;
      if (cover.nombreProyecto) payload.nombreProyecto = cover.nombreProyecto;
      if (cover.nombreArquitecto) payload.nombreArquitecto = cover.nombreArquitecto;
      if (cover.fechaDocumento) payload.fechaDocumento = cover.fechaDocumento;

      const response = await fetch('http://localhost:8080/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Error del servidor: ${response.statusText}`);
      }

      const result = await response.json();
      setIsLoading(false);

      if (result.success) {
        setResults(result);
        setCurrentStep(3); // Mover al paso de resultados
        showMessageUI('🎉 ¡Generación Exitosa! Accede a tus artefactos.', 'success');
      } else {
        showMessageUI(`❌ La generación falló: ${result.message || 'Error desconocido'}`, 'error');
      }

    } catch (error) {
      console.error("Error al generar el documento:", error);
      setIsLoading(false);
      showMessageUI(`❌ Error al generar el documento: ${error.message}`, 'error');
    }
  };
  
  
  // Reinicia todo el estado para comenzar un nuevo proceso
  const restartProcess = () => {
    setCurrentStep(1);
    setFiles({ propuesta: null, especificacion: null });
    setProjectType('');
    setResults(null);
    setIsLoading(false);
    showMessageUI('Proceso reiniciado.', 'info');
  };

  // --- RENDERIZADO DEL COMPONENTE ---
  return (
    <div className="bg-globant-gray min-h-screen p-4 sm:p-8 font-sans flex justify-center items-start">
      <div className="w-full max-w-5xl mt-10">
        {/* Header de la aplicación */}
        <header className="flex items-center justify-between mb-8 sm:mb-10 p-4 border-b border-gray-200">
          <div className="flex items-center">
            <div className="text-3xl font-extrabold text-globant-dark mr-2">
              <span className="text-globant-green">AI</span>Pod
            </div>
            <h1 className="text-xl font-light text-gray-600 ml-4 border-l pl-4">
              Generador de Documentos de Arquitectura
            </h1>
          </div>
          <div className="text-sm font-medium text-gray-500 hidden sm:block">
            v1.2 - Solution Architect Agent
          </div>
        </header>

        {/* Contenedor principal con el wizard */}
        <main className="pod-container p-6 sm:p-10 rounded-2xl shadow-lg">
          {/* Navegación de los pasos */}
          <nav className="flex justify-between mb-10 border-b border-gray-200">
            <button onClick={() => setCurrentStep(1)} className={`py-3 px-2 flex-1 text-center font-semibold transition duration-300 ${currentStep === 1 ? 'step-active' : 'step-inactive'}`}>
              1. Cargar Fuentes
            </button>
            <button onClick={() => canGoToStep2 && setCurrentStep(2)} disabled={!canGoToStep2} className={`py-3 px-2 flex-1 text-center font-semibold transition duration-300 ${currentStep === 2 ? 'step-active' : 'step-inactive'}`}>
              2. Configurar IA
            </button>
            <button onClick={() => results && setCurrentStep(3)} disabled={!results} className={`py-3 px-2 flex-1 text-center font-semibold transition duration-300 ${currentStep === 3 ? 'step-active' : 'step-inactive'}`}>
              3. Resultados
            </button>
          </nav>

          {/* Renderizado condicional del contenido de cada paso */}
          {currentStep === 1 && (
            <section>
              <h2 className="text-2xl font-bold text-globant-dark mb-6">Paso 1: Suministrar Documentos Fuente</h2>
              <p className="text-gray-600 mb-6">El Agente IA analizará estos archivos para extraer entidades clave con spaCy.</p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <UploadDropzone
                  icon={<svg className="w-10 h-10 text-globant-green mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"></path></svg>}
                  title="Arrastra o haz clic para subir Propuesta (.docx, .pdf)"
                  subtitle="El documento primario de alto nivel."
                  file={files.propuesta}
                  fileType="propuesta"
                  onFileChange={handleFileChange}
                />
                <UploadDropzone
                  icon={<svg className="w-10 h-10 text-accent-blue mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"></path></svg>}
                  title="Arrastra o haz clic para subir Especificación Funcional"
                  subtitle="Detalle de requisitos y flujos de negocio."
                  file={files.especificacion}
                  fileType="especificacion"
                  onFileChange={handleFileChange}
                />
              </div>
              <div className="mt-8 flex justify-end">
                <button onClick={() => setCurrentStep(2)} disabled={!canGoToStep2} className="px-8 py-3 bg-globant-dark text-white font-bold rounded-lg transition duration-200 hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed">
                  Continuar a Configuración (2)
                </button>
              </div>
            </section>
          )}

          {currentStep === 2 && (
            <section>
              <h2 className="text-2xl font-bold text-globant-dark mb-6">Paso 2: Configurar el Agente IA</h2>
              <p className="text-gray-600 mb-6">Selecciona el tipo de proyecto para cargar el prompt adecuado en Semantic Kernel.</p>
              <div className="mb-8 p-6 bg-gray-50 rounded-lg border border-gray-200">
                <label htmlFor="projectType" className="block text-lg font-bold text-globant-dark mb-2">Tipo de Arquitectura a Generar</label>
                <select id="projectType" value={projectType} onChange={(e) => setProjectType(e.target.value)} className="mt-1 block w-full pl-4 pr-10 py-3 text-base border-gray-300 focus:outline-none focus:ring-globant-green focus:border-globant-green sm:text-lg rounded-xl shadow-sm">
                  <option value="">-- Seleccione un tipo de proyecto/prompt --</option>
                  <option value="modernizacion">Modernización de Aplicaciones</option>
                  <option value="powerplatform">Power Platform</option>
                  <option value="powerbi">Power BI</option>
                  <option value="integracion">Integración de Sistemas</option>
                  <option value="ai_project">Proyectos de Inteligencia Artificial (ML) - MVP</option>
                  <option value="agentesia">Agentes de IA</option>
                </select>
              </div>
              {/* Metadatos de Portada */}
              <div className="mb-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-semibold text-globant-dark mb-2">Nombre del Cliente</label>
                  <input type="text" value={cover.nombreCliente} onChange={(e) => setCover(prev => ({...prev, nombreCliente: e.target.value}))} placeholder="Ej. Banco Compartamos" className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:ring-globant-green focus:border-globant-green" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-globant-dark mb-2">Nombre del Proyecto</label>
                  <input type="text" value={cover.nombreProyecto} onChange={(e) => setCover(prev => ({...prev, nombreProyecto: e.target.value}))} placeholder="Ej. Agente IA Marketing" className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:ring-globant-green focus:border-globant-green" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-globant-dark mb-2">Nombre del Arquitecto</label>
                  <input type="text" value={cover.nombreArquitecto} onChange={(e) => setCover(prev => ({...prev, nombreArquitecto: e.target.value}))} placeholder="Ej. Ana Gómez" className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:ring-globant-green focus:border-globant-green" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-globant-dark mb-2">Fecha del Documento</label>
                  <input type="date" value={cover.fechaDocumento} onChange={(e) => setCover(prev => ({...prev, fechaDocumento: e.target.value}))} className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:ring-globant-green focus:border-globant-green" />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-4 items-center justify-between p-6 bg-accent-blue/10 rounded-lg border border-accent-blue/30">
                <div className="flex items-center">
                  <svg className="w-6 h-6 text-accent-blue mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
                  <p className="text-lg font-medium text-globant-dark">Listo para Iniciar la Generación</p>
                </div>
                <button onClick={handleGeneration} disabled={!canGenerate || isLoading} className="w-full sm:w-auto px-8 py-3 bg-globant-green text-white font-bold rounded-lg transition duration-200 hover:bg-green-700 focus:outline-none focus:ring-4 focus:ring-globant-green/50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center">
                  {isLoading && <Spinner />}
                  <span>{isLoading ? 'Procesando...' : 'Generar Documento y Diagramas'}</span>
                </button>
              </div>
            </section>
          )}

          {currentStep === 3 && results && (
            <section>
              <h2 className="text-2xl font-bold text-globant-dark mb-6">Paso 3: Documento de Arquitectura Generado</h2>
              <p className="text-gray-600 mb-6">El Semantic Kernel ha completado el procesamiento. Los resultados han sido almacenados en MinIO.</p>
              <div className="bg-globant-dark text-white p-6 rounded-xl mb-6 flex justify-between items-center shadow-lg">
                <div className="flex items-center">
                  <svg className="w-8 h-8 text-globant-green mr-4" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM6 20V4h7v4h4v12H6z"/><path d="M12 11H8v2h4v-2zM8 15h8v2H8v-2z"/></svg>
                  <div>
                    <p className="font-bold text-lg">Documento Final de Arquitectura</p>
                    <a href={results.documentUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-gray-300 hover:text-white underline transition duration-150">
                      {results.documentUrl.split('/').pop()}
                    </a>
                  </div>
                </div>
                <a href={results.documentUrl} target="_blank" rel="noopener noreferrer" className="px-5 py-2 bg-globant-green text-globant-dark font-bold rounded-full hover:bg-green-700 hover:text-white transition duration-150">
                  Descargar
                </a>
              </div>
              <div className="p-6 bg-gray-100 rounded-xl border border-gray-200">
                <p className="font-bold text-xl text-globant-dark mb-4">Diagramas y Artefactos Adicionales</p>
                <ul className="space-y-3">
                  {results.diagrams.map((diagram, index) => (
                    <li key={index} className="flex items-center text-gray-700">
                      <svg className="w-5 h-5 text-accent-blue mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0011.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"></path></svg>
                      <a href={diagram.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent-blue underline">
                        {diagram.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-8 flex justify-between">
                <button onClick={restartProcess} className="px-6 py-2 bg-gray-300 text-globant-dark font-medium rounded-lg hover:bg-gray-400">
                  Reiniciar Proceso
                </button>
              </div>
            </section>
          )}

          {message.text && (
            <div className={`mt-8 p-4 text-sm rounded-lg border-l-4 ${message.type === 'success' ? 'bg-green-100 border-green-500 text-green-700' : message.type === 'error' ? 'bg-red-100 border-red-500 text-red-700' : 'bg-blue-100 border-blue-500 text-blue-700'}`} role="alert">
              {message.text}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
