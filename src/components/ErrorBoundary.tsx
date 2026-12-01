import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onResetHome?: () => void;
  fallbackTitleAr?: string;
  fallbackTitleEn?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

function detectChunkLoadFailure(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    msg
  );
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      isChunkError: false,
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: detectChunkLoadFailure(error),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Unhandled view error:', error, info?.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, isChunkError: false });
    this.props.onResetHome?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let isEn = false;
    try {
      isEn = localStorage.getItem('mm_lang') === 'en' || document.documentElement.lang === 'en';
    } catch {}

    const title = this.state.isChunkError
      ? isEn
        ? 'A platform update is ready'
        : 'يتوفر تحديث جديد للمنصة'
      : isEn
      ? this.props.fallbackTitleEn || 'Something went wrong'
      : this.props.fallbackTitleAr || 'حدث خطأ غير متوقع في عرض هذه الصفحة';

    const description = this.state.isChunkError
      ? isEn
        ? 'A new version was deployed or your network dropped briefly while loading this section. Reload to continue smoothly.'
        : 'تم تحديث ملفات المنصة أو انقطع الاتصال لحظياً أثناء تحميل القسم. أعد تحميل الصفحة للمتابعة بأمان.'
      : isEn
      ? 'You can reload the page or return to the main screen safely without losing saved progress.'
      : 'يمكنك إعادة تحميل الصفحة أو العودة للرئيسية بأمان دون فقدان بياناتك المحفوظة.';

    return (
      <div
        dir={isEn ? 'ltr' : 'rtl'}
        className="min-h-[60vh] flex items-center justify-center p-4 sm:p-8 font-cairo bg-[#fafffb] dark:bg-slate-950"
      >
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              {title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {description}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full sm:flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>{isEn ? 'Reload Page' : 'إعادة تحميل الصفحة'}</span>
            </button>

            {this.props.onResetHome && (
              <button
                type="button"
                onClick={this.handleReset}
                className="w-full sm:flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Home className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Back to Home' : 'العودة للرئيسية'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
