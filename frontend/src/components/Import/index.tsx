import { useState } from 'react'
import { CheckIcon } from '@heroicons/react/24/outline'
import FileUpload from './FileUpload'
import FieldMapping from './FieldMapping'
import ImportPreview from './ImportPreview'
import ImportComplete from './ImportComplete'

export type CsvRow = Record<string, string>

export interface FieldMap {
  csvColumn: string
  targetField: string | null // null means ignore
}

const steps = [
  { id: 'upload', name: 'Upload CSV' },
  { id: 'mapping', name: 'Map Fields' },
  { id: 'preview', name: 'Preview' },
  { id: 'complete', name: 'Complete' },
]

export default function Import() {
  const [currentStep, setCurrentStep] = useState(0)
  const [csvData, setCsvData] = useState<CsvRow[]>([])
  const [csvHeaders, setCsvHeaders] = useState<string[]>([])
  const [fieldMappings, setFieldMappings] = useState<FieldMap[]>([])
  const [importResult, setImportResult] = useState<{ success: number; errors: string[] } | null>(null)

  const handleFileLoaded = (headers: string[], data: CsvRow[]) => {
    setCsvHeaders(headers)
    setCsvData(data)
    // Initialize mappings with auto-detection
    const initialMappings = headers.map(header => ({
      csvColumn: header,
      targetField: autoDetectField(header),
    }))
    setFieldMappings(initialMappings)
    setCurrentStep(1)
  }

  const handleMappingComplete = (mappings: FieldMap[]) => {
    setFieldMappings(mappings)
    setCurrentStep(2)
  }

  const handleImportComplete = (result: { success: number; errors: string[] }) => {
    setImportResult(result)
    setCurrentStep(3)
  }

  const handleStartOver = () => {
    setCurrentStep(0)
    setCsvData([])
    setCsvHeaders([])
    setFieldMappings([])
    setImportResult(null)
  }

  return (
    <div className="h-full flex flex-col p-6">
      <h2 className="text-2xl font-semibold text-gray-900 mb-6">Import Features</h2>

      {/* Progress steps */}
      <nav className="mb-8">
        <ol className="flex items-center">
          {steps.map((step, index) => (
            <li key={step.id} className={`flex items-center ${index < steps.length - 1 ? 'flex-1' : ''}`}>
              <div className="flex items-center">
                <span
                  className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium ${
                    index < currentStep
                      ? 'bg-primary-600 text-white'
                      : index === currentStep
                      ? 'bg-primary-100 text-primary-700 border-2 border-primary-600'
                      : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {index < currentStep ? (
                    <CheckIcon className="w-5 h-5" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={`ml-2 text-sm font-medium ${
                    index <= currentStep ? 'text-gray-900' : 'text-gray-500'
                  }`}
                >
                  {step.name}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div
                  className={`flex-1 h-0.5 mx-4 ${
                    index < currentStep ? 'bg-primary-600' : 'bg-gray-200'
                  }`}
                />
              )}
            </li>
          ))}
        </ol>
      </nav>

      {/* Step content */}
      <div className="flex-1 overflow-hidden">
        {currentStep === 0 && (
          <FileUpload onFileLoaded={handleFileLoaded} />
        )}
        {currentStep === 1 && (
          <FieldMapping
            csvHeaders={csvHeaders}
            csvData={csvData}
            initialMappings={fieldMappings}
            onBack={() => setCurrentStep(0)}
            onComplete={handleMappingComplete}
          />
        )}
        {currentStep === 2 && (
          <ImportPreview
            csvData={csvData}
            fieldMappings={fieldMappings}
            onBack={() => setCurrentStep(1)}
            onImportComplete={handleImportComplete}
          />
        )}
        {currentStep === 3 && importResult && (
          <ImportComplete
            result={importResult}
            onStartOver={handleStartOver}
          />
        )}
      </div>
    </div>
  )
}

// Auto-detect field mapping based on column name
function autoDetectField(header: string): string | null {
  const normalized = header.toLowerCase().trim()
  
  if (normalized === 'title' || normalized === 'name' || normalized === 'feature' || normalized === 'feature name') {
    return 'title'
  }
  if (normalized === 'description' || normalized === 'desc' || normalized === 'details') {
    return 'description'
  }
  if (normalized === 'project' || normalized === 'project name') {
    return 'project'
  }
  if (normalized === 'milestone' || normalized === 'milestone name' || normalized === 'release') {
    return 'milestone'
  }
  if (normalized === 'cost' || normalized === 'sprints' || normalized === 'cost sprints' || normalized === 'effort' || normalized === 'size') {
    return 'costSprints'
  }
  
  return null // Default to ignore
}
