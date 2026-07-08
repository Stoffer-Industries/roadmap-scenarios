import { CheckCircleIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline'
import { Link } from 'react-router-dom'

interface ImportCompleteProps {
  result: { success: number; errors: string[] }
  onStartOver: () => void
}

export default function ImportComplete({ result, onStartOver }: ImportCompleteProps) {
  const hasErrors = result.errors.length > 0
  const hasSuccess = result.success > 0

  return (
    <div className="max-w-xl mx-auto text-center">
      {hasSuccess && !hasErrors ? (
        <>
          <CheckCircleIcon className="w-16 h-16 mx-auto text-green-500 mb-4" />
          <h3 className="text-xl font-semibold text-gray-900 mb-2">
            Import Successful!
          </h3>
          <p className="text-gray-600 mb-8">
            {result.success} feature{result.success !== 1 ? 's' : ''} have been imported.
          </p>
        </>
      ) : hasErrors && !hasSuccess ? (
        <>
          <ExclamationCircleIcon className="w-16 h-16 mx-auto text-red-500 mb-4" />
          <h3 className="text-xl font-semibold text-gray-900 mb-2">
            Import Failed
          </h3>
          <p className="text-gray-600 mb-4">
            No features were imported due to errors.
          </p>
        </>
      ) : (
        <>
          <CheckCircleIcon className="w-16 h-16 mx-auto text-yellow-500 mb-4" />
          <h3 className="text-xl font-semibold text-gray-900 mb-2">
            Import Completed with Warnings
          </h3>
          <p className="text-gray-600 mb-4">
            {result.success} feature{result.success !== 1 ? 's' : ''} imported, {result.errors.length} error{result.errors.length !== 1 ? 's' : ''}.
          </p>
        </>
      )}

      {hasErrors && (
        <div className="mb-8 p-4 bg-red-50 border border-red-200 rounded-lg text-left">
          <h4 className="font-medium text-red-800 mb-2">Errors:</h4>
          <ul className="text-sm text-red-700 space-y-1">
            {result.errors.slice(0, 10).map((error, index) => (
              <li key={index}>{error}</li>
            ))}
            {result.errors.length > 10 && (
              <li className="italic">...and {result.errors.length - 10} more errors</li>
            )}
          </ul>
        </div>
      )}

      <div className="flex justify-center gap-4">
        <button
          onClick={onStartOver}
          className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
        >
          Import More
        </button>
        <Link
          to="/list"
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
        >
          View Features
        </Link>
      </div>
    </div>
  )
}
