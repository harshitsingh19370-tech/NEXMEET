'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Terminal, Key, Copy, Trash2, Plus, Shield, Search,
  BookOpen, CheckCircle2, AlertTriangle, Cpu, Sparkles, Clock, Check, X, RefreshCw
} from 'lucide-react';
import { mcpApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { Button, Input, Label, Select, Card, CardHeader, CardContent, Badge, showToast } from '@/components/ui';

export default function MCPDeveloperPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const isAuthorized = user?.role === 'admin' || user?.role === 'developer';

  const [status, setStatus] = useState<any>(null);
  const [tokens, setTokens] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [extServers, setExtServers] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [tokenName, setTokenName] = useState('');
  const [allowWrite, setAllowWrite] = useState(false);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [newProvider, setNewProvider] = useState('google_calendar');
  const [newName, setNewName] = useState('');
  const [newEndpoint, setNewEndpoint] = useState('');
  const [newToken, setNewToken] = useState('');
  const [addingServer, setAddingServer] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  // Cross-meeting search tester
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<any>(null);
  const [searching, setSearching] = useState(false);

  const loadData = async () => {
    try {
      const [sRes, tRes, aRes, srvRes, appRes] = await Promise.all([
        mcpApi.status(),
        mcpApi.listTokens(),
        mcpApi.audit(),
        mcpApi.listServers(),
        mcpApi.listApprovals(),
      ]);
      setStatus(sRes.data);
      setTokens(tRes.data);
      setAudit(aRes.data);
      setExtServers(srvRes.data);
      setApprovals(appRes.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (user && !isAuthorized) {
      router.replace('/dashboard');
      return;
    }
    if (isAuthorized) {
      loadData();
    }
  }, [user, isAuthorized, router]);

  if (!user || !isAuthorized) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-3">
        <Shield className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="text-lg font-semibold text-white">Developer &amp; Administrator Access Required</h1>
        <p className="text-xs text-slate-400">Redirecting to your dashboard…</p>
      </div>
    );
  }

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenName.trim()) return;
    setCreating(true);
    try {
      const { data } = await mcpApi.createToken({ name: tokenName.trim(), allow_write: allowWrite });
      setNewRawToken(data.raw_token);
      setTokenName('');
      setAllowWrite(false);
      await loadData();
      showToast({ type: 'success', message: 'MCP token generated! Copy it now — it will not be shown again.' });
    } catch {
      showToast({ type: 'error', message: 'Failed to create MCP token' });
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await mcpApi.revokeToken(id);
      await loadData();
      showToast({ type: 'info', message: 'MCP token revoked' });
    } catch {
      showToast({ type: 'error', message: 'Failed to revoke token' });
    }
  };

  const handleSearchTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const { data } = await mcpApi.searchWorkflow(searchQuery.trim());
      setSearchResult(data);
    } catch {
      showToast({ type: 'error', message: 'Search failed' });
    } finally {
      setSearching(false);
    }
  };

  const apiOrigin = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').trim().replace(/\/+$/, '');
  const mcpEndpoint = `${apiOrigin}/mcp`;

  const clientConfigSnippet = JSON.stringify({
    mcpServers: {
      nexmeet: {
        url: mcpEndpoint,
        transport: 'streamable-http',
        headers: {
          Authorization: 'Bearer <YOUR_NAXMEET_MCP_TOKEN>',
        },
      },
    },
  }, null, 2);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1">
          <Cpu className="w-4 h-4" /> Model Context Protocol
        </div>
        <h1 className="text-2xl font-bold text-white">NAXMEET MCP Developer Portal</h1>
        <p className="text-slate-400 text-sm mt-1">
          Connect external MCP-compatible AI clients (Claude Desktop, Cursor, custom agents) to authorized NAXMEET meetings.
        </p>
      </div>

      {/* Endpoint Details */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <Card>
          <CardHeader className="border-b border-white/5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Terminal className="w-5 h-5 text-amber-400" />
                <h2 className="text-base font-semibold text-white">MCP Server Endpoints &amp; Security</h2>
              </div>
              <Badge variant="success">Streamable HTTP + STDIO</Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-5 space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-surface-light border border-white/5">
                <div className="text-xs text-slate-400 mb-1">Remote Streamable HTTP Endpoint</div>
                <div className="flex items-center justify-between gap-2">
                  <code className="text-sm text-amber-300 font-mono truncate">{mcpEndpoint}</code>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => { navigator.clipboard.writeText(mcpEndpoint); showToast({ type: 'success', message: 'Endpoint copied' }); }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-light border border-white/5">
                <div className="text-xs text-slate-400 mb-1">Local Development (STDIO)</div>
                <code className="text-xs text-slate-300 font-mono break-all">
                  NAXMEET_USER_EMAIL=you@example.com python -m app.mcp_server.stdio_runner
                </code>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 flex items-start gap-3 text-xs text-slate-300">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong>Security Defaults:</strong> All tokens default to <strong>read-only</strong> (`mcp:read`).
                Every MCP request enforces user ownership, participant consent verification, 60 req/min rate limiting, and audit logging.
                Write tools queue an approval request before modifying data or calling external systems.
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Scoped MCP API Tokens */}
      <Card>
        <CardHeader className="border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <Key className="w-5 h-5 text-yellow-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Scoped MCP API Tokens</h2>
              <p className="text-xs text-slate-400">Tokens are hashed at rest (SHA-256) and never displayed again after creation.</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-5 space-y-5">
          <form onSubmit={handleCreateToken} className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <Label htmlFor="tokName">Token Label</Label>
              <Input
                id="tokName"
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                placeholder="e.g. Claude Desktop (Read-Only)"
                required
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 pb-3 cursor-pointer">
              <input
                type="checkbox"
                checked={allowWrite}
                onChange={(e) => setAllowWrite(e.target.checked)}
                className="rounded border-white/20 bg-surface-light"
              />
              Allow Write Tools (Approval Required)
            </label>
            <Button type="submit" loading={creating}>
              <Plus className="w-4 h-4" /> Generate Token
            </Button>
          </form>

          {newRawToken && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4" /> Copy your new MCP token now — it will never be shown again:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 p-2 rounded-lg bg-black/40 text-xs font-mono text-amber-200 break-all">
                  {newRawToken}
                </code>
                <Button
                  size="sm"
                  onClick={() => { navigator.clipboard.writeText(newRawToken); showToast({ type: 'success', message: 'Token copied' }); }}
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </Button>
              </div>
            </div>
          )}

          <div className="divide-y divide-white/5">
            {tokens.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No MCP tokens created yet.</p>
            ) : (
              tokens.map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white">{t.name}</span>
                      <code className="text-xs text-slate-400 font-mono">{t.token_prefix}••••••••</code>
                      {t.is_revoked ? (
                        <Badge variant="danger">Revoked</Badge>
                      ) : t.allow_write ? (
                        <Badge variant="warning">Read + Write</Badge>
                      ) : (
                        <Badge variant="success">Read-Only</Badge>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Last used: {t.last_used_at ? new Date(t.last_used_at).toLocaleString() : 'Never'}
                    </div>
                  </div>
                  {!t.is_revoked && (
                    <Button size="sm" variant="danger" onClick={() => handleRevoke(t.id)}>
                      <Trash2 className="w-3.5 h-3.5" /> Revoke
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Capabilities: Resources & Tools */}
      {status && (
        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="border-b border-white/5">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-400" />
                <h2 className="text-base font-semibold text-white">Exposed MCP Resources ({status.resources?.length})</h2>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              {status.resources?.map((uri: string) => (
                <div key={uri} className="p-2.5 rounded-lg bg-surface-light border border-white/5 font-mono text-xs text-amber-300">
                  {uri}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-white/5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-yellow-400" />
                <h2 className="text-base font-semibold text-white">Exposed MCP Tools ({status.tools?.length})</h2>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              {status.tools?.map((tool: any) => (
                <div key={tool.name} className="p-2.5 rounded-lg bg-surface-light border border-white/5 flex items-center justify-between">
                  <span className="font-mono text-xs text-slate-200">{tool.name}</span>
                  <Badge variant={tool.access === 'read' ? 'success' : 'warning'}>
                    {tool.access === 'read' ? 'Read-Only' : 'Write (Approval)'}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Client Setup Snippet */}
      <Card>
        <CardHeader className="border-b border-white/5">
          <h2 className="text-base font-semibold text-white">MCP Client Setup (Claude Desktop / Cursor / Remote HTTP)</h2>
        </CardHeader>
        <CardContent className="pt-4">
          <pre className="p-4 rounded-xl bg-black/50 border border-white/5 text-xs font-mono text-slate-300 overflow-x-auto">
            {clientConfigSnippet}
          </pre>
        </CardContent>
      </Card>

      {/* Cross-Meeting Natural Language Search Workflow Tester */}
      <Card>
        <CardHeader className="border-b border-white/5">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-white">Cross-Meeting Intelligence Search (MCP Workflow)</h2>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <form onSubmit={handleSearchTest} className="flex gap-3">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ask across all your consented meetings (e.g. 'What did Amit say about Docker?')"
            />
            <Button type="submit" loading={searching}>Search</Button>
          </form>

          {searchResult && (
            <div className="p-4 rounded-xl bg-surface-light border border-white/10 space-y-3">
              <p className="text-sm text-slate-200">{searchResult.answer}</p>
              {searchResult.references?.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/5">
                  <div className="text-xs font-semibold text-slate-400">Source References:</div>
                  {searchResult.references.map((ref: any, idx: number) => (
                    <div key={idx} className="text-xs text-slate-400 flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="text-amber-300 font-medium">{ref.meeting_title}</span>
                      <span>• {ref.speaker}</span>
                      <span className="font-mono text-slate-500">#{ref.sequence_no}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* External MCP Servers & Approval Request Management */}
      <Card>
        <CardHeader className="border-b border-white/5">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-white">External MCP Servers &amp; Write Approvals</h2>
          </div>
        </CardHeader>
        <CardContent className="pt-5 space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newName.trim() || !newEndpoint.trim()) return;
              setAddingServer(true);
              try {
                await mcpApi.addServer({
                  name: newName.trim(),
                  provider: newProvider,
                  endpoint_url: newEndpoint.trim(),
                  credentials: newToken.trim() ? { token: newToken.trim() } : {},
                  permission_mode: 'read_only',
                });
                setNewName('');
                setNewEndpoint('');
                setNewToken('');
                await loadData();
                showToast({ type: 'success', message: 'External MCP server registered.' });
              } catch {
                showToast({ type: 'error', message: 'Failed to add external MCP server' });
              } finally {
                setAddingServer(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <Select value={newProvider} onChange={(e) => setNewProvider(e.target.value)}>
              <option value="google_calendar">Google Calendar</option>
              <option value="slack">Slack</option>
              <option value="notion">Notion</option>
              <option value="github">GitHub</option>
              <option value="crm">CRM</option>
              <option value="custom">Custom</option>
            </Select>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Server label" required />
            <Input value={newEndpoint} onChange={(e) => setNewEndpoint(e.target.value)} placeholder="https://mcp.example.com/mcp" required />
            <div className="flex gap-2">
              <Input type="password" value={newToken} onChange={(e) => setNewToken(e.target.value)} placeholder="Bearer token (opt)" />
              <Button type="submit" loading={addingServer} className="shrink-0">
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          </form>

          {extServers.length > 0 && (
            <div className="divide-y divide-white/5">
              {extServers.map((srv) => (
                <div key={srv.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-white">{srv.name} <span className="text-slate-500">({srv.provider})</span></div>
                    <div className="text-slate-400 font-mono truncate">{srv.endpoint_url}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={connectingId === srv.id}
                      onClick={async () => {
                        setConnectingId(srv.id);
                        try {
                          await mcpApi.connectServer(srv.id);
                          await loadData();
                        } finally {
                          setConnectingId(null);
                        }
                      }}
                    >
                      <RefreshCw className="w-3 h-3" /> Test
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const nextMode = srv.permission_mode === 'read_only' ? 'approval_required' : 'read_only';
                        await mcpApi.updateServerPermissions(srv.id, nextMode);
                        await loadData();
                      }}
                    >
                      {srv.permission_mode}
                    </Button>
                    <button
                      onClick={async () => { await mcpApi.removeServer(srv.id); await loadData(); }}
                      className="text-slate-500 hover:text-red-400 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {approvals.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/5">
              <div className="text-xs font-semibold text-slate-300">Approval Request Queue</div>
              {approvals.map((app) => (
                <div key={app.id} className="p-2.5 rounded-lg bg-[#14110B] border border-white/5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="text-white font-medium">{app.tool_name} ({app.status})</div>
                    <div className="text-slate-400 font-mono truncate">{JSON.stringify(app.arguments)}</div>
                  </div>
                  {app.status === 'pending' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button size="sm" onClick={async () => { await mcpApi.approveAction(app.id); await loadData(); }}>
                        <Check className="w-3.5 h-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="danger" onClick={async () => { await mcpApi.rejectAction(app.id); await loadData(); }}>
                        <X className="w-3.5 h-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Audit Log */}
      <Card>
        <CardHeader className="border-b border-white/5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            <h2 className="text-base font-semibold text-white">Recent MCP Audit Trail</h2>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {audit.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">No MCP audit events recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/5 max-h-60 overflow-y-auto">
              {audit.map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Badge variant="default">{ev.event_type}</Badge>
                    <span className="text-slate-400 font-mono truncate max-w-md">{JSON.stringify(ev.metadata)}</span>
                  </div>
                  <span className="text-slate-500">{new Date(ev.created_at).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
