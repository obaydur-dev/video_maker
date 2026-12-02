import React, { useState } from 'react';
import { Check, Copy, CopyPlus, FolderOpen, History, Trash2, X } from 'lucide-react';
import { ProjectHistoryMeta } from '../engine/projectStorage';

interface ProjectHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  activeProjectId: string;
  history: ProjectHistoryMeta[];
  onLoad: (id: string) => void;
  onDuplicate: (id: string) => void;
  onCopyJson: (id: string) => Promise<void>;
  onDelete: (id: string) => void;
}

function formatLastSaved(ts: number): string {
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

export const ProjectHistoryDrawer: React.FC<ProjectHistoryDrawerProps> = ({
  open,
  onClose,
  activeProjectId,
  history,
  onLoad,
  onDuplicate,
  onCopyJson,
  onDelete,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#13161F] border-l border-[#232836] h-full flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#232836]">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-[#F5A623]" />
            <div>
              <h2 className="text-base font-bold text-white">প্রজেক্ট হিস্ট্রি (Project History)</h2>
              <p className="text-xs text-slate-400">
                IndexedDB + localStorage-এ অটো-সেভ করা প্রজেক্টসমূহ
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close history"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E222D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {history.length === 0 ? (
            <div className="text-center py-12 px-4 space-y-2">
              <p className="text-sm font-medium text-slate-300">কোনো সেভ করা প্রজেক্ট নেই</p>
              <p className="text-xs text-slate-500">
                আপনি যেকোনো প্রজেক্ট এডিট করলে তা স্বয়ংক্রিয়ভাবে এখানে সংরক্ষিত হবে।
              </p>
            </div>
          ) : (
            history.map((item) => {
              const isCurrent = item.id === activeProjectId;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl p-4 border space-y-3 transition-colors ${
                    isCurrent
                      ? 'bg-[#181B24] border-[#F5A623]/60'
                      : 'bg-[#181B24] border-[#232836]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white truncate">{item.title}</h3>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-[#10B981] shrink-0">
                          বর্তমানে চালু
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                      <span>{item.size}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.durationSec}s</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.sceneCount} দৃশ্য</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatLastSaved(item.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        onLoad(item.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5A623] hover:bg-[#FBBF24] text-[#0F1117] text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>চালু করুন</span>
                    </button>

                    <button
                      onClick={() => onDuplicate(item.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                      <span>ডুপ্লিকেট</span>
                    </button>

                    <button
                      onClick={async () => {
                        await onCopyJson(item.id);
                        setCopiedId(item.id);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-slate-200 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === item.id ? 'Copied' : 'JSON কপি'}</span>
                    </button>

                    <button
                      onClick={() => onDelete(item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#222734] hover:bg-rose-950/60 text-rose-400 text-xs font-medium transition-colors ml-auto whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ডিলিট</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
