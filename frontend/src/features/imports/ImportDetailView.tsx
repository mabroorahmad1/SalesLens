import { useState, useEffect, useCallback } from "react";
import {
  ArrowLeft,
  Download,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  AlertTriangle,
  Info,
} from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { StatusChip } from "@/shared/ui/StatusChip";
import { SearchInput } from "@/shared/ui/SearchInput";
import { TableSkeleton } from "@/shared/ui/TableSkeleton";
import { PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState } from "@/shared/ui/EmptyState";
import { notify } from "@/shared/lib/notify";
import { api, type ImportJob, type ImportErrorItem } from "@/shared/lib/api";
import { mapJobStatusToChip } from "@/shared/lib/format";

export interface ImportDetailViewProps {
  jobId: string;
  onBack: () => void;
  onNavigate?: (nav: string) => void;
}

export function ImportDetailView({
  jobId,
  onBack,
  onNavigate: _onNavigate,
}: ImportDetailViewProps) {
  const [job, setJob] = useState<ImportJob | null>(null);
  const [errors, setErrors] = useState<ImportErrorItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRetrying, setIsRetrying] = useState(false);
  const [codeFilter, setCodeFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const loadJobData = useCallback(async () => {
    try {
      const [jobData, errorsData] = await Promise.all([
        api.imports.getDetail(jobId),
        api.imports.getErrors(jobId, { limit: 100 }),
      ]);
      setJob(jobData);
      setErrors(errorsData || []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to load job details.";
      notify.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    loadJobData();
  }, [loadJobData]);

  // Polling if job is running or queued
  useEffect(() => {
    if (
      !job ||
      (job.status !== "running" &&
        job.status !== "pending" &&
        job.status !== "queued")
    )
      return;

    const timer = setInterval(() => {
      loadJobData();
    }, 2000);
    return () => clearInterval(timer);
  }, [job, loadJobData]);

  const handleDownloadErrorsCsv = () => {
    const url = `/api/v1/imports/${jobId}/errors.csv`;
    window.open(url, "_blank");
    notify.success("Errors CSV download initiated.");
  };

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      await api.imports.retry(jobId);
      notify.success("Job re-queued for processing.");
      await loadJobData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not retry job.";
      notify.error(msg);
    } finally {
      setIsRetrying(false);
    }
  };

  const filteredErrors = errors.filter((err) => {
    const code = err.code || err.error_code || "";
    const col = err.column || err.column_name || "";
    const msg = err.message || err.error_message || "";
    const matchesCode = codeFilter === "all" || code === codeFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      msg.toLowerCase().includes(q) ||
      err.row_number.toString().includes(q) ||
      col.toLowerCase().includes(q) ||
      (err.raw_row && err.raw_row.toLowerCase().includes(q));

    return matchesCode && matchesSearch;
  });

  const uniqueErrorCodes = Array.from(
    new Set(
      errors
        .map((e) => e.code || e.error_code || "")
        .filter((c) => Boolean(c))
    )
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--canvas-bg)]">
      <div className="p-4 sm:p-6 space-y-6 w-full">
        <PageHeader
          leading={
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
              onClick={onBack}
            >
              Back
            </Button>
          }
          title={
            <span className="inline-flex items-center gap-2 flex-wrap">
              <span className="truncate max-w-md">
                {job?.original_filename || `Job #${jobId}`}
              </span>
              {job && (
                <StatusChip
                  status={mapJobStatusToChip(job.status)}
                  label={job.status.replace(/_/g, " ")}
                />
              )}
            </span>
          }
          description={
            <>
              Feed ID: <span className="font-calibri text-slate-600">{jobId}</span>
            </>
          }
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={loadJobData}
                title="Refresh job status"
                disabled={isLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                  />
                }
              >
                Refresh
              </Button>

              {job?.status === "failed" && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={
                    <RotateCcw
                      className={`w-3.5 h-3.5 ${
                        isRetrying ? "animate-spin" : ""
                      }`}
                    />
                  }
                  disabled={isRetrying}
                  onClick={handleRetry}
                >
                  {isRetrying ? "Retrying..." : "Retry Ingestion"}
                </Button>
              )}

              {errors.length > 0 && (
                <Button
                  variant="secondary"
                  size="md"
                  leftIcon={<Download className="w-3.5 h-3.5 text-slate-500" />}
                  onClick={handleDownloadErrorsCsv}
                >
                  Download Errors CSV
                </Button>
              )}
            </>
          }
        />

        {/* Failure Alert Banner */}
        {job?.failure_message && (
          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900 space-y-1">
            <div className="flex items-center gap-2 font-bold text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Ingestion Terminated: {job.failure_code || "ERROR"}</span>
            </div>
            <p>{job.failure_message}</p>
          </div>
        )}

        {/* Ingestion Warnings Banner */}
        {job?.warnings && job.warnings.length > 0 && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-950 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-amber-800">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                Warnings Detected During Parsing ({job.warnings.length})
              </span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-900">
              {job.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Ingestion Stats Cards */}
        {job && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3.5">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-medium text-slate-500">
                Total Rows
              </span>
              <p className="text-lg font-bold text-slate-900 tabular-nums font-heading">
                {job.total_rows.toLocaleString()}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-medium text-slate-500">
                Imported Valid
              </span>
              <p className="text-lg font-bold text-[var(--primary)] tabular-nums font-heading">
                {job.rows_imported.toLocaleString()}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-medium text-slate-500">
                Duplicates Skipped
              </span>
              <p className="text-lg font-bold text-slate-600 tabular-nums font-heading">
                {job.rows_duplicate.toLocaleString()}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-medium text-slate-500">
                Failed Rows
              </span>
              <p className="text-lg font-bold text-rose-600 tabular-nums font-heading">
                {job.rows_failed.toLocaleString()}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1 col-span-2 sm:col-span-1">
              <span className="text-[11px] font-medium text-slate-500">
                Throughput
              </span>
              <p className="text-lg font-bold text-slate-900 tabular-nums font-heading">
                {job.rows_per_second != null
                  ? `${Math.round(job.rows_per_second).toLocaleString()} r/s`
                  : job.duration_seconds != null
                  ? `${job.duration_seconds.toFixed(1)}s`
                  : "—"}
              </p>
            </div>
          </div>
        )}

        {/* Validation Errors Header & Toolbar */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 font-heading">
                Row Rejection Audit ({errors.length} Recorded Errors)
              </h2>
              <p className="text-xs text-slate-500">
                Deterministic schema constraints, range violations, and field
                syntax validation failures.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {/* Code filter */}
              <div className="relative">
                <select
                  aria-label="Filter error code"
                  value={codeFilter}
                  onChange={(e) => setCodeFilter(e.target.value)}
                  className="appearance-none bg-white border border-slate-200 text-xs font-medium text-slate-800 rounded-lg pl-3 pr-7 py-1.5 focus:outline-none focus:border-[var(--primary)] cursor-pointer shadow-2xs"
                >
                  <option value="all">All Error Codes ({errors.length})</option>
                  {uniqueErrorCodes.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="w-48 sm:w-60">
                <SearchInput
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter row, column, message..."
                />
              </div>
            </div>
          </div>

          {/* Errors Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              {isLoading ? (
                <TableSkeleton rows={6} columns={5} />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="px-4 py-2.5">Row #</th>
                      <th className="px-4 py-2.5">Column</th>
                      <th className="px-4 py-2.5">Error Code</th>
                      <th className="px-4 py-2.5">Violation Detail</th>
                      <th className="px-4 py-2.5">Raw Record Extract</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredErrors.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4">
                          <EmptyState
                            variant="success"
                            icon={<CheckCircle2 className="w-5 h-5" />}
                            title="No validation errors found"
                            description={
                              errors.length === 0
                                ? "All records in this ingestion batch were clean and conformant."
                                : "No errors matching the active filters."
                            }
                          />
                        </td>
                      </tr>
                    ) : (
                      filteredErrors.map((err, idx) => {
                        const code =
                          err.code || err.error_code || "VALIDATION_ERROR";
                        const col = err.column || err.column_name || "—";
                        const msg = err.message || err.error_message || "";
                        return (
                          <tr
                            key={err.id || `${err.row_number}-${col}-${idx}`}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="px-4 py-3 font-calibri font-bold text-rose-600 tabular-nums whitespace-nowrap">
                              #{err.row_number}
                            </td>
                            <td className="px-4 py-3 font-calibri text-slate-800 whitespace-nowrap">
                              {col}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <StatusChip status="failed" label={code} />
                            </td>
                            <td className="px-4 py-3 text-slate-600">{msg}</td>
                            <td className="px-4 py-3 max-w-xs">
                              {err.raw_row ? (
                                <code className="text-[11px] font-calibri text-slate-600 bg-slate-50 px-2 py-1 rounded border border-slate-200 block truncate">
                                  {err.raw_row}
                                </code>
                              ) : (
                                <span className="text-slate-400 italic">
                                  n/a
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
