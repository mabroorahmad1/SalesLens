import { useState, useEffect, useRef, useCallback } from "react";
import {
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Upload,
  RefreshCw,
  RotateCcw,
  UploadCloud,
} from "lucide-react";
import { SubTabs } from "@/shared/ui/SubTabs";
import { KpiCard } from "@/shared/ui/KpiCard";
import { Button } from "@/shared/ui/Button";
import { StatusChip } from "@/shared/ui/StatusChip";
import { SearchInput } from "@/shared/ui/SearchInput";
import { TableSkeleton } from "@/shared/ui/TableSkeleton";
import { PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState } from "@/shared/ui/EmptyState";
import { notify } from "@/shared/lib/notify";
import { api, type ImportJob } from "@/shared/lib/api";
import {
  formatShortDateTime,
  mapJobStatusToChip,
} from "@/shared/lib/format";

export interface ImportsViewProps {
  onSelectJob?: (jobId: string) => void;
  onNavigate?: (nav: string) => void;
}

export function ImportsView({
  onSelectJob,
  onNavigate: _onNavigate,
}: ImportsViewProps = {}) {
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchJobs = useCallback(async () => {
    try {
      const data = await api.imports.list(50);
      setJobs(data || []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to load import jobs.";
      notify.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Auto-poll if any job is currently queued, running or pending
  useEffect(() => {
    const hasRunningJob = jobs.some(
      (j) =>
        j.status === "running" ||
        j.status === "pending" ||
        j.status === "queued"
    );
    if (!hasRunningJob) return;

    const interval = setInterval(() => {
      fetchJobs();
    }, 2000);

    return () => clearInterval(interval);
  }, [jobs, fetchJobs]);

  const uploadFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      notify.error("Invalid file format. Please upload a standard CSV file.");
      return;
    }

    setIsUploading(true);
    try {
      const res = await api.imports.upload(file);
      notify.success(
        res.message || `File "${file.name}" uploaded successfully.`
      );
      await fetchJobs();
      if (res.job_id && onSelectJob) {
        onSelectJob(res.job_id);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to upload CSV.";
      notify.error(msg);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await uploadFile(file);
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleRetryJob = async (jobId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.imports.retry(jobId);
      notify.success("Job re-queued for processing.");
      await fetchJobs();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not retry job.";
      notify.error(msg);
    }
  };

  // KPIs
  const totalJobs = jobs.length;
  const completedJobs = jobs.filter((j) => j.status === "completed").length;
  const warningJobs = jobs.filter(
    (j) => j.status === "completed_with_errors"
  ).length;
  const failedJobs = jobs.filter((j) => j.status === "failed").length;

  const activeJob = jobs.find(
    (j) =>
      j.status === "running" ||
      j.status === "pending" ||
      j.status === "queued"
  );

  // Filtering
  const filteredJobs = jobs.filter((j) => {
    const matchesTab =
      activeTab === "all" ||
      (activeTab === "completed" &&
        (j.status === "completed" || j.status === "completed_with_errors")) ||
      (activeTab === "running" &&
        (j.status === "running" ||
          j.status === "pending" ||
          j.status === "queued")) ||
      (activeTab === "failed" && j.status === "failed");

    const matchesSearch =
      j.original_filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.id.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesTab && matchesSearch;
  });

  return (
    <div
      className="flex-1 flex flex-col min-w-0 bg-[var(--canvas-bg)]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden file input for uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="p-4 sm:p-6 space-y-6 w-full">
        <PageHeader
          title="CSV Ingestion"
          description="High-throughput streaming ingestion with line-by-line validation and deterministic deduplication."
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={fetchJobs}
                title="Refresh jobs"
                disabled={isLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                  />
                }
              >
                Refresh
              </Button>

              <Button
                variant="primary"
                size="md"
                leftIcon={
                  <Upload
                    className={`w-3.5 h-3.5 ${
                      isUploading ? "animate-bounce" : ""
                    }`}
                  />
                }
                disabled={isUploading}
                onClick={handleUploadClick}
              >
                {isUploading ? "Uploading Feed..." : "Upload Sales CSV"}
              </Button>
            </>
          }
        />

        {/* Drag & Drop Zone */}
        <div
          onClick={handleUploadClick}
          className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-150 flex flex-col items-center justify-center gap-2 ${
            isDragOver
              ? "border-[var(--primary)] bg-emerald-50/50 scale-[1.005]"
              : "border-slate-300 bg-white hover:border-[var(--primary)] hover:bg-slate-50/80"
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[var(--primary)]">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900">
              {isUploading
                ? "Streaming and validating CSV payload..."
                : isDragOver
                ? "Drop your sales CSV file here"
                : "Click or drag & drop to ingest sales feed"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Supports large UTF-8 and UTF-8-BOM CSV feeds up to 2,000,000 rows
            </p>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Feeds Processed"
            value={totalJobs.toString()}
            icon={<FileSpreadsheet className="w-5 h-5 text-[var(--primary)]" />}
          />
          <KpiCard
            label="Clean Completions"
            value={completedJobs.toString()}
            icon={<CheckCircle2 className="w-5 h-5 text-[var(--primary)]" />}
          />
          <KpiCard
            label="Feeds with Row Errors"
            value={warningJobs.toString()}
            icon={<AlertTriangle className="w-5 h-5 text-amber-600" />}
          />
          <KpiCard
            label="Rejected / Failed"
            value={failedJobs.toString()}
            icon={<Clock className="w-5 h-5 text-rose-600" />}
          />
        </div>

        {/* Real Active Job Ingestion Progress Card */}
        {activeJob && (
          <div className="rounded-xl border border-emerald-200 bg-white p-5 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full bg-[var(--primary)] shrink-0" />
                <span className="text-xs font-semibold text-slate-900">
                  Active Ingestion: {activeJob.original_filename}
                </span>
                <StatusChip status="active" label={activeJob.phase} />
              </div>
              <span className="text-xs font-bold text-[var(--primary)] tabular-nums">
                {activeJob.percentage}% Complete
              </span>
            </div>

            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className="bg-[var(--primary)] h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(5, activeJob.percentage))}%`,
                }}
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-[11px] text-slate-500">
              <span className="tabular-nums">
                {activeJob.rows_imported.toLocaleString()} imported /{" "}
                {activeJob.rows_read.toLocaleString()} scanned of{" "}
                {activeJob.total_rows.toLocaleString()} total rows
              </span>
              <span className="tabular-nums text-rose-600 font-medium">
                {activeJob.rows_failed.toLocaleString()} errors detected
              </span>
            </div>
          </div>
        )}

        {/* Filters & Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <SubTabs
            tabs={[
              { id: "all", label: "All Ingestions", count: totalJobs },
              {
                id: "completed",
                label: "Completed",
                count: completedJobs + warningJobs,
              },
              { id: "running", label: "Active", count: activeJob ? 1 : 0 },
              { id: "failed", label: "Failed", count: failedJobs },
            ]}
            activeTabId={activeTab}
            onChange={setActiveTab}
          />

          <div className="w-full sm:w-64">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search feed name or ID..."
            />
          </div>
        </div>

        {/* Ingestion Jobs Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <TableSkeleton rows={6} columns={9} />
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="px-4 py-2.5">Feed Filename</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Rows Total</th>
                    <th className="px-4 py-2.5 text-right">Imported</th>
                    <th className="px-4 py-2.5 text-right">Duplicates</th>
                    <th className="px-4 py-2.5 text-right">Failed</th>
                    <th className="px-4 py-2.5">Duration</th>
                    <th className="px-4 py-2.5">Uploaded</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredJobs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4">
                        <EmptyState
                          icon={<FileSpreadsheet className="w-5 h-5" />}
                          title="No ingestion feeds found"
                          description="Upload or drop sales order CSV files to populate analytics."
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredJobs.map((j) => (
                      <tr
                        key={j.id}
                        onClick={() => onSelectJob?.(j.id)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <FileSpreadsheet className="w-4 h-4 text-[var(--primary)] shrink-0" />
                            <span className="font-medium text-slate-900 group-hover:text-[var(--primary)] transition-colors truncate max-w-[200px]">
                              {j.original_filename}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusChip
                            status={mapJobStatusToChip(j.status)}
                            label={j.status.replace(/_/g, " ")}
                          />
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">
                          {j.total_rows.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-[var(--primary)]">
                          {j.rows_imported.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                          {j.rows_duplicate.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-rose-600">
                          {j.rows_failed.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {j.duration_seconds != null
                            ? `${j.duration_seconds.toFixed(1)}s`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-500 tabular-nums whitespace-nowrap">
                          {formatShortDateTime(j.created_at)}
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            {j.status === "failed" && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Retry failed ingestion"
                                onClick={(e) => handleRetryJob(j.id, e)}
                              >
                                <RotateCcw className="w-3.5 h-3.5 text-[var(--primary)]" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onSelectJob?.(j.id)}
                            >
                              View Detail
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
