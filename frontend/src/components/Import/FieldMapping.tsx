import { useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon } from '@heroicons/react/24/outline'
import type { CsvRow, FieldMap } from './index'

interface FieldMappingProps {
  csvHeaders: string[]
  csvData: CsvRow[]
  initialMappings: FieldMap[]
  onBack: () => void
  onComplete: (mappings: FieldMap[]) => void
}

const targetFields = [
  { value: null, label: '-- Ignore this column --' },
  { value: 'title', label: 'Title (required)', required: true },
  { value: 'description', label: 'Description' },
  { value: 'project', label: 'Project' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'costSprints', label: 'Cost (Sprints)' },
]

export default function FieldMapping({ csvHeaders: _csvHeaders, csvData, initialMappings, onBack, onComplete }: FieldMappingProps) {
  const [mappings, setMappings] = useState<FieldMap[]>(initialMappings)
  const [error, setError] = useState<string | null>(null)

  const handleMappingChange = (csvColumn: string, targetField: string | null) => {
    setMappings(prev =>
      prev.map(m =>
        m.csvColumn === csvColumn ? { ...m, targetField } : m
      )
    )
    setError(null)
  }

  const handleContinue = () => {
    // Validate that title is mapped
    const titleMapping = mappings.find(m => m.targetField === 'title')
    if (!titleMapping) {
      setError('You must map at least one column to "Title"')
      return
    }
    onComplete(mappings)
  }

  // Get sample values for a column (first 3 non-empty)
  const getSampleValues = (column: string): string[] => {
    return csvData
      .map(row => row[column])
      .filter(val => val && val.trim())
      .slice(0, 3)
  }

  return (
    <div className="h-full flex flex-col">
      <p className="text-sm text-gray-600 mb-6">
        Map your CSV columns to feature fields. Columns mapped to "Ignore" will not be imported.
      </p>

      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-auto">
        <table className="w-full max-w-3xl">
          <thead className="bg-gray-50 sticky top-0">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">CSV Column</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">Sample Values</th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">Map To</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {mappings.map((mapping) => {
              const samples = getSampleValues(mapping.csvColumn)
              return (
                <tr key={mapping.csvColumn}>
                  <td className="px-4 py-3">
                    <code className="text-sm bg-gray-100 px-2 py-1 rounded">
                      {mapping.csvColumn}
                    </code>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-sm text-gray-500 space-y-1">
                      {samples.length > 0 ? (
                        samples.map((val, i) => (
                          <div key={i} className="truncate max-w-[200px]" title={val}>
                            {val}
                          </div>
                        ))
                      ) : (
                        <span className="italic">No values</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={mapping.targetField || ''}
                      onChange={(e) => handleMappingChange(
                        mapping.csvColumn,
                        e.target.value || null
                      )}
                      className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                        mapping.targetField === null
                          ? 'border-gray-200 text-gray-400'
                          : 'border-gray-300 text-gray-900'
                      }`}
                    >
                      {targetFields.map((field) => (
                        <option key={field.value || 'ignore'} value={field.value || ''}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex justify-between pt-6 border-t border-gray-200 mt-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          Back
        </button>
        <button
          onClick={handleContinue}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
        >
          Continue
          <ArrowRightIcon className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
