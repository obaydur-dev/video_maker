import React from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';
import { resetCorruptedSavedState } from '../engine/projectStorage';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onResetApp?: () => void;
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export function clearPotentiallyCorruptStorage(): void {
  void resetCorruptedSavedState().catch(() => {});
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'অপ্রত্যাশিত রেন্ডারিং ত্রুটি ঘটেছে।',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('BanglaMotion ErrorBoundary caught error:', error, info);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleSafeReset = () => {
    void resetCorruptedSavedState()
      .catch(() => {})
      .finally(() => {
        if (this.props.onResetApp) {
          this.props.onResetApp();
          this.setState({ hasError: false, errorMessage: '' });
        } else {
          try {
            window.location.reload();
          } catch {
            this.setState({ hasError: false, errorMessage: '' });
          }
        }
      });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const wrapperClass = this.props.compact
      ? 'mx-auto max-w-2xl my-12 px-6'
      : 'min-h-screen bg-[#0F1117] text-slate-100 flex items-center justify-center p-6';

    return (
      <div className={wrapperClass}>
        <div className="w-full max-w-lg rounded-2xl bg-[#181B24] border border-amber-500/40 p-7 space-y-5 shadow-2xl">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-[#F5A623] shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-white">
                অ্যাপ রেন্ডার করতে সাময়িক সমস্যা হয়েছে
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                কালো স্ক্রিনের বদলে স্টুডিওটি নিরাপদ রিকভারি মোডে থামানো হয়েছে। পূর্বের কোনো ত্রুটিপূর্ণ ড্রাফট বা বড় JSON ডেটার কারণে এমন হতে পারে।
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl bg-[#0F1117] border border-[#232836] px-4 py-3 text-xs font-mono text-rose-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={this.handleSafeReset}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F5A623] hover:bg-[#FBBF24] text-[#0F1117] text-xs font-bold transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>নিরাপদ ডিফল্ট স্টেটে রিকভার করুন</span>
            </button>

            <button
              onClick={this.handleRetry}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#222734] hover:bg-[#2C3344] text-slate-100 border border-[#31384B] text-xs font-semibold transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>আবার চেষ্টা করুন</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
