{{/*
Expand the name of the chart.
*/}}
{{- define "roadmap-scenarios.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "roadmap-scenarios.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "roadmap-scenarios.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "roadmap-scenarios.labels" -}}
helm.sh/chart: {{ include "roadmap-scenarios.chart" . }}
{{ include "roadmap-scenarios.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels
*/}}
{{- define "roadmap-scenarios.selectorLabels" -}}
app.kubernetes.io/name: {{ include "roadmap-scenarios.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Frontend labels
*/}}
{{- define "roadmap-scenarios.frontend.labels" -}}
{{ include "roadmap-scenarios.labels" . }}
app.kubernetes.io/component: frontend
{{- end }}

{{- define "roadmap-scenarios.frontend.selectorLabels" -}}
{{ include "roadmap-scenarios.selectorLabels" . }}
app.kubernetes.io/component: frontend
{{- end }}

{{/*
Backend labels
*/}}
{{- define "roadmap-scenarios.backend.labels" -}}
{{ include "roadmap-scenarios.labels" . }}
app.kubernetes.io/component: backend
{{- end }}

{{- define "roadmap-scenarios.backend.selectorLabels" -}}
{{ include "roadmap-scenarios.selectorLabels" . }}
app.kubernetes.io/component: backend
{{- end }}

{{/*
Postgres labels
*/}}
{{- define "roadmap-scenarios.postgres.labels" -}}
{{ include "roadmap-scenarios.labels" . }}
app.kubernetes.io/component: postgres
{{- end }}

{{- define "roadmap-scenarios.postgres.selectorLabels" -}}
{{ include "roadmap-scenarios.selectorLabels" . }}
app.kubernetes.io/component: postgres
{{- end }}

{{/*
Database URL helper
*/}}
{{- define "roadmap-scenarios.databaseUrl" -}}
{{- if .Values.backend.env.databaseUrl }}
{{- .Values.backend.env.databaseUrl }}
{{- else if .Values.postgres.enabled }}
{{- printf "postgresql://%s:%s@%s-postgres:%d/%s?schema=public" .Values.postgres.auth.username .Values.postgres.auth.password (include "roadmap-scenarios.fullname" .) (int .Values.postgres.service.port) .Values.postgres.auth.database }}
{{- else }}
{{- fail "Either backend.env.databaseUrl must be set or postgres.enabled must be true" }}
{{- end }}
{{- end }}
