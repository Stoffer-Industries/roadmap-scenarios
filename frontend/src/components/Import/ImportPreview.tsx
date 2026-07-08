import { useState } from 'react'
import { ArrowLeftIcon, ArrowUpTrayIcon } from '@heroicons/react/24/outline'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { CsvRow, FieldMap } from './index'
import { api } from '../../api'

interface ImportPreviewProps {
  csvData: CsvRow[]
  fieldMappings: FieldMap[]
  onBack: () => void
  onImportComplete: (result: { success: number; errors: string[] }) => void
}

interface ImportPayload {
  features: {
    title: string
    description?: string
    project?: string
    milestone?: string
    costSprints?: number
  }[]
}

export default function ImportPreview({ csvData, fieldMappings, onBack, onImportComplete }: ImportPreviewProps) {
  const queryClient = useQueryClient()
  const [isImporting, setIsImporting] = useState(false)

  // Transform CSV data based on mappings
  const transformedData = csvData.map(row => {
    const feature: Record<string, string | number | undefined> = {}
    
    fieldMappings.forEach(mapping => {
      if (mapping.targetField) {
        let value: string | number | undefined = row[mapping.csvColumn]
        
        // Convert costSprints to number
        if (mapping.targetField === 'costSprints' && value) {
          const parsed = parseInt(value as string, 10)
          value = isNaN(parsed) ? 1 : Math.max(1, parsed)
        }
        
        feature[mapping.targetField] = value
      }
    })
    
    return feature
  }).filter(f => f.title) // Filter out rows without title

  const importMutation = useMutation({
    mutationFn: (payload: ImportPayload) => 
      api.post<{ success: number; errors: string[] }>('/import/features', payload),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['features'] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['milestones'] })
      onImportComplete(result)
    },
    onError: (error: Error) => {
      onImportComplete({ success: 0, errors: [error.message] })
    },
  })

  const handleImport = () => {
    setIsImporting(true)
    const payload: ImportPayload = {
      features: transformedData.map(f => ({
        title: f.title as string,
        description: f.description as string | undefined,
        project: f.project as string | undefined,
        milestone: f.milestone as string | undefined,
        costSprints: f.costSprints as number | undefined,
      })),
    }
    importMutation.mutate(payload)
  }

  // Get mapped column headers for preview
  const previewColumns = fieldMappings
    .filter(m => m.targetField)
    .map(m => ({
      csvColumn: m.csvColumn,
      targetField: m.targetField!,
      label: getFieldLabel(m.targetField!),
    }))

  return (
    <div className="h-full flex flex-col">
      <div className="mb-4">
        <p className="text-sm text-gray-600">
          Review your data before importing. {transformedData.length} features will be created.
        </p>
      </div>

      <div className="flex-1 overflow-auto border border-gray-200 rounded-lg">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 sticky top-0">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-600 w-12">#</th>
              {previewColumns.map(col => (
                <th key={col.targetField} className="px-4 py-3 text-left font-medium text-gray-600">
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {transformedData.slice(0, 50).map((row, index) => (
              <tr key={index} className="hover:bg-gray-50">
                <td className="px-4 py-2 text-gray-500">{index + 1}</td>
                {previewColumns.map(col => (
                  <td key={col.targetField} className="px-4 py-2 text-gray-900">
                    <div className="truncate max-w-[200px]" title={String(row[col.targetField] || '')}>
                      {row[col.targetField] || <span className="text-gray-400">-</span>}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {transformedData.length > 50 && (
          <div className="px-4 py-3 bg-gray-50 text-sm text-gray-500 text-center">
            Showing first 50 of {transformedData.length} rows
          </div>
        )}
      </div>

      <div className="flex justify-between pt-6 border-t border-gray-200 mt-6">
        <button
          onClick={onBack}
          disabled={isImporting}
          className="flex items-center gap-2 px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-50"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          Back
        </button>
        <button
          onClick={handleImport}
          disabled={isImporting || transformedData.length === 0}
          className="flex items-center gap-2 px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
        >
          {isImporting ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Importing...
            </>
          ) : (
            <>
              <ArrowUpTrayIcon className="w-4 h-4" />
              Import {transformedData.length} Features
            </>
          )}
        </button>
      </div>
    </div>
  )
}

function getFieldLabel(field: string): string {
  const labels: Record<string, string> = {
    title: 'Title',
    description: 'Description',
    project: 'Project',
    milestone: 'Milestone',
    costSprints: 'Cost (Sprints)',
  }
  return labels[field] || field
}
