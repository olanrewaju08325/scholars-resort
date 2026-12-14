import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { RefreshCcw, AlertTriangle, Bug, Copy, Trash2, Database, Terminal } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { errorTracker, type SystemErrorLog } from '@/lib/diagnosticsTracker';
import { getErrorDiagLogs, clearErrorDiagLogs } from '@/lib/errorDiagStorage';
import { AdminActivityLog } from '@/components/AdminActivityLog';

export const LogsTab = () => {
  const [activeTab, setActiveTab] = useState<'audit' | 'errors'>('errors');

  // Error Diagnostics State
  const [liveErrorLogs, setLiveErrorLogs] = useState<SystemErrorLog[]>([]);
  const [persistedErrorLogs, setPersistedErrorLogs] = useState<SystemErrorLog[]>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [errorSearch, setErrorSearch] = useState('');
  const [errorFilter, setErrorFilter] = useState('all');

  useEffect(() => {
    // Subscribe to local ErrorTracker updates
    const unsubscribe = errorTracker.subscribe((updated) => {
      setLiveErrorLogs([...updated]);
    });
    return unsubscribe;
  }, []);

  const fetchPersistedErrors = useCallback(async () => {
    setLoadingErrors(true);
    const merged: SystemErrorLog[] = [];

    // 1. Load local error_diag network/render errors
    try {
      const localDiags = getErrorDiagLogs();
      for (const item of localDiags) {
        merged.push({
          id: `local_${item.id}`,
          type: item.status >= 400 ? 'database_error' : 'runtime_error',
          message: `[${item.method} ${item.status}] ${item.endpoint}: ${item.errorMessage}`,
          stack: item.requestPayload ? JSON.stringify(item.requestPayload, null, 2) : undefined,
          component: item.endpoint,
          timestamp: item.timestamp,
        });
      }
    } catch {
      // Ignore storage read failure
    }

    // 2. Load Supabase platform_error_logs rows
    try {
      const { data, error } = await supabase
        .from('platform_error_logs')
        .select('id, error_type, error_message, error_context, created_at')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const rawType = String(row.error_type || 'runtime_error');
          const mappedType: SystemErrorLog['type'] =
            rawType === 'database_error' || rawType === 'ai_error' || rawType === 'unhandled_rejection'
              ? rawType
              : 'runtime_error';
          merged.push({
            id: `db_${row.id}`,
            type: mappedType,
            message: row.error_message || 'Recorded platform error',
            stack: row.error_context?.stack || row.error_context?.component_stack,
            component: row.error_context?.component || row.error_context?.url || rawType,
            timestamp: row.created_at || new Date().toISOString(),
          });
        }
      }
    } catch {
      // Ignore if platform_error_logs table is unreachable
    } finally {
      setPersistedErrorLogs(merged);
      setLoadingErrors(false);
    }
  }, []);

  useEffect(() => {
    fetchPersistedErrors();
  }, [fetchPersistedErrors]);

  const handleClearErrors = () => {
    errorTracker.clearLogs();
    clearErrorDiagLogs();
    setPersistedErrorLogs((prev) => prev.filter((item) => item.id.startsWith('db_')));
    toast.success('Local error console cleared.');
  };

  const copyTrace = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Error trace copied to clipboard!');
  };

  // Deduplicate by message + timestamp minute bucket and sort newest first
  const combinedErrors = [...liveErrorLogs, ...persistedErrorLogs]
    .filter((item, index, arr) => {
      const key = `${item.message}::${String(item.timestamp || '').slice(0, 16)}`;
      return arr.findIndex((other) => `${other.message}::${String(other.timestamp || '').slice(0, 16)}` === key) === index;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const filteredErrors = combinedErrors.filter(err => {
    const matchesFilter = errorFilter === 'all' || err.type === errorFilter;
    const matchesSearch = !errorSearch || 
      err.message.toLowerCase().includes(errorSearch.toLowerCase()) || 
      (err.stack && err.stack.toLowerCase().includes(errorSearch.toLowerCase())) ||
      (err.component && err.component.toLowerCase().includes(errorSearch.toLowerCase()));
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold font-display text-slate-100 flex items-center gap-2">
            <Terminal className="w-6 h-6 text-primary" /> Centralized Diagnostics & Error Logs
          </h2>
          <p className="text-slate-400 text-sm">Real-time error tracking, persisted error reports, and audit activity logging.</p>
        </div>
        
        <div className="flex gap-2">
          <Button 
            variant={activeTab === 'errors' ? 'default' : 'outline'} 
            onClick={() => setActiveTab('errors')}
            className="gap-2 text-xs"
          >
            <Bug className="w-4 h-4 text-red-400" /> Error Console ({combinedErrors.length})
          </Button>
          <Button 
            variant={activeTab === 'audit' ? 'default' : 'outline'} 
            onClick={() => setActiveTab('audit')}
            className="gap-2 text-xs"
          >
            <Database className="w-4 h-4 text-blue-400" /> Audit Activity Logs
          </Button>
        </div>
      </div>

      {activeTab === 'errors' ? (
        <div className="space-y-4">
          <Card className="bg-slate-900 border-slate-800 text-slate-100">
            <CardHeader className="py-4 border-b border-slate-800">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                  <CardTitle className="text-base flex items-center gap-2 text-red-400">
                    <AlertTriangle className="w-5 h-5 text-red-400" /> Live & Persisted Error Console
                  </CardTitle>
                  <CardDescription className="text-slate-400">
                    Catches runtime JavaScript errors, failed database/API requests, and React boundary crashes automatically.
                  </CardDescription>
                </div>

                <div className="flex gap-2 w-full md:w-auto">
                  <Input 
                    placeholder="Search stack traces & messages..." 
                    value={errorSearch}
                    onChange={e => setErrorSearch(e.target.value)}
                    className="bg-slate-950 border-slate-800 text-xs w-full md:w-64"
                  />
                  <select 
                    value={errorFilter} 
                    onChange={e => setErrorFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 text-slate-300 text-xs rounded-md px-2"
                  >
                    <option value="all">All Error Types</option>
                    <option value="runtime_error">Runtime Error</option>
                    <option value="unhandled_rejection">Unhandled Promise</option>
                    <option value="database_error">Database / API Error</option>
                    <option value="ai_error">AI Error</option>
                  </select>
                  <Button variant="outline" size="icon" onClick={fetchPersistedErrors} disabled={loadingErrors} title="Refresh error logs">
                    <RefreshCcw className={`w-4 h-4 text-slate-300 ${loadingErrors ? 'animate-spin' : ''}`} />
                  </Button>
                  <Button variant="outline" size="icon" onClick={handleClearErrors} title="Clear local console errors">
                    <Trash2 className="w-4 h-4 text-red-400" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              {filteredErrors.length === 0 ? (
                <div className="py-12 text-center text-slate-500 font-mono text-sm border-2 border-dashed border-slate-800 rounded-xl">
                  <Bug className="w-10 h-10 mx-auto text-green-500 opacity-50 mb-3" />
                  <p className="text-slate-300 font-bold">No active errors detected.</p>
                  <p className="text-xs text-slate-500 mt-1">Platform code and database calls are executing cleanly.</p>
                </div>
              ) : (
                filteredErrors.map((err) => (
                  <div key={err.id} className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2 font-mono text-xs">
                    <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                          err.type === 'database_error' ? 'bg-amber-500/20 text-amber-400' :
                          err.type === 'ai_error' ? 'bg-purple-500/20 text-purple-400' :
                          'bg-red-500/20 text-red-400'
                        }`}>
                          {err.type.replace('_', ' ')}
                        </span>
                        {err.component && <span className="text-slate-400">[{err.component}]</span>}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-500">{new Date(err.timestamp).toLocaleString()}</span>
                        <Button size="icon" variant="ghost" className="w-6 h-6" onClick={() => copyTrace(`${err.message}\n${err.stack || ''}`)}>
                          <Copy className="w-3.5 h-3.5 text-slate-400 hover:text-white" />
                        </Button>
                      </div>
                    </div>

                    <p className="text-red-400 font-bold leading-relaxed">{err.message}</p>

                    {err.stack && (
                      <pre className="p-2 bg-slate-900 rounded border border-slate-800 text-slate-400 overflow-x-auto text-[11px] leading-snug">
                        {err.stack}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <AdminActivityLog />
      )}
    </div>
  );
};
