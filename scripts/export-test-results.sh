#!/usr/bin/env bash
# Export Playwright test results to a text file for easy sharing.
# Usage: ./scripts/export-test-results.sh [output-file]
# Run after: npm run test:e2e (or this will run tests)

OUTPUT="${1:-test-results-summary.txt}"

echo "Playwright Test Results - $(date)" > "$OUTPUT"
echo "" >> "$OUTPUT"

cd ../ 
# Use list reporter for readable output
PLAYWRIGHT_BASE_URL="${PLAYWRIGHT_BASE_URL:-http://localhost:8010}" \
  npx playwright test --reporter=list 2>&1 | tee -a "$OUTPUT" \

echo "" >> "$OUTPUT"
echo "---" >> "$OUTPUT"
echo "Full report: npx playwright show-report" >> "$OUTPUT"

echo "Results written to $OUTPUT"
