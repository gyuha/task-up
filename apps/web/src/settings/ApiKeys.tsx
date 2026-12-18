import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, useSend } from '../api';

interface ApiKeyItem {
  id: number;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface CreatedApiKey extends ApiKeyItem {
  key: string;
}

export function ApiKeys() {
  const qc = useQueryClient();
  const send = useSend();
  const keys = useQuery<ApiKeyItem[]>({
    queryKey: ['api-keys'],
    queryFn: () => api('GET', 'auth/api-keys'),
  });

  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState<'key' | 'mcp' | 'skills' | null>(null);

  const origin = window.location.origin;
  const serverUrl = `${origin}/api`;
  const mcpSnippet = created
    ? JSON.stringify(
        {
          mcpServers: {
            'task-up': {
              url: serverUrl,
              headers: {
                Authorization: `Bearer ${created.key}`,
              },
            },
          },
        },
        null,
        2,
      )
    : '';
  const skillsSnippet = `# 1. skills.sh CLI로 스킬 설치\nnpx skills add <owner>/task-up --skill task-up\n\n# 2. 발급된 API 키로 서버 연결 설정\nnode ~/.agents/skills/task-up/scripts/taskup.mjs configure --url ${origin} --key ${created ? created.key : '<YOUR_API_KEY>'}`;

  const copyText = async (text: string, which: 'key' | 'mcp' | 'skills') => {
    await navigator.clipboard?.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied((cur) => (cur === which ? null : cur)), 2000);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    send.mutate(['POST', 'auth/api-keys', { name: trimmed }], {
      onSuccess: (res: CreatedApiKey) => {
        setCreated(res);
        setName('');
        void qc.invalidateQueries({ queryKey: ['api-keys'] });
      },
    });
  };

  const handleRevoke = (item: ApiKeyItem) => {
    if (!confirm(`"${item.name}" API 키를 폐기할까요? 연결된 MCP 호스트의 접근이 즉시 차단됩니다.`)) return;
    send.mutate(['DELETE', `auth/api-keys/${item.id}`], {
      onSuccess: () => {
        if (created?.id === item.id) setCreated(null);
        void qc.invalidateQueries({ queryKey: ['api-keys'] });
      },
    });
  };

  return (
    <div style={{ maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h2 style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <KeyRound size={20} /> API Keys
        </h2>
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
          MCP 호스트(Claude Desktop, Cursor 등)나 외부 도구에서 Task Up 서버에 연결할 때 사용하는 개인 API 키를 발급합니다.
          요청 헤더에 <code>Authorization: Bearer &lt;API_KEY&gt;</code> 또는 <code>X-API-Key: &lt;API_KEY&gt;</code>를 포함해 인증할 수 있습니다.
        </p>
      </div>

      {/* Create form */}
      <form onSubmit={handleCreate} style={{ display: 'flex', gap: 8 }}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="키 이름 (예: Claude Desktop MCP)"
          maxLength={80}
          style={{
            flex: 1,
            height: 36,
            padding: '0 10px',
            border: '1px solid var(--border)',
            borderRadius: 6,
            background: '#fff',
          }}
        />
        <button type="submit" className="btn primary" disabled={!name.trim() || send.isPending}>
          <Plus size={15} /> 새 API 키 발급
        </button>
      </form>

      {/* One-time reveal banner */}
      {created && (
        <div
          style={{
            border: '1px solid #2e8555',
            background: '#edf7f1',
            borderRadius: 8,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 14, color: '#1b5e3a' }}>
            새 API 키가 발급되었습니다 — 이 화면을 닫으면 다시 볼 수 없으니 지금 복사해 두세요.
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <code
              style={{
                flex: 1,
                padding: '8px 10px',
                background: '#fff',
                border: '1px solid var(--border)',
                borderRadius: 6,
                fontSize: 13,
                wordBreak: 'break-all',
              }}
            >
              {created.key}
            </code>
            <button type="button" className="btn" onClick={() => void copyText(created.key, 'key')}>
              {copied === 'key' ? <><Check size={14} /> 복사됨</> : <><Copy size={14} /> 복사</>}
            </button>
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 4 }}>MCP 호스트 연결 설정 예시</div>
          <div style={{ position: 'relative' }}>
            <pre
              style={{
                margin: 0,
                padding: '10px 12px',
                background: '#fff',
                border: '1px solid var(--border)',
                borderRadius: 6,
                fontSize: 12,
                overflowX: 'auto',
              }}
            >
              {mcpSnippet}
            </pre>
            <button
              type="button"
              className="btn"
              style={{ position: 'absolute', top: 8, right: 8, padding: '3px 8px', fontSize: 12 }}
              onClick={() => void copyText(mcpSnippet, 'mcp')}
            >
              {copied === 'mcp' ? <><Check size={12} /> 복사됨</> : <><Copy size={12} /> JSON 복사</>}
            </button>
          </div>
        </div>
      )}

      {/* Skills CLI (npx skills) install & configure */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 14, background: '#fff', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>Skills CLI (<code>npx skills</code>) 설치 및 설정</div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          <code>skills.sh</code> 표준 형식으로 이 저장소의 <code>task-up</code> 스킬을 설치하고 발급된 API 키를 연결할 수 있습니다.
        </p>
        <div style={{ position: 'relative' }}>
          <pre
            style={{
              margin: 0,
              padding: '10px 12px',
              background: '#fafafa',
              border: '1px solid var(--border)',
              borderRadius: 6,
              fontSize: 12,
              overflowX: 'auto',
            }}
          >
            {skillsSnippet}
          </pre>
          <button
            type="button"
            className="btn"
            style={{ position: 'absolute', top: 8, right: 8, padding: '3px 8px', fontSize: 12 }}
            onClick={() => void copyText(skillsSnippet, 'skills')}
          >
            {copied === 'skills' ? <><Check size={12} /> 복사됨</> : <><Copy size={12} /> 복사</>}
          </button>
        </div>
      </div>

      {/* Active keys list */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--border)',
            fontWeight: 600,
            fontSize: 13.5,
            background: '#fafafa',
          }}
        >
          발급된 API 키 ({keys.data?.length ?? 0})
        </div>
        {!keys.data?.length ? (
          <div className="muted" style={{ padding: 20, textAlign: 'center', fontSize: 13.5 }}>
            아직 발급된 API 키가 없습니다.
          </div>
        ) : (
          keys.data.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 14px',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{item.name}</div>
                <div className="muted" style={{ fontSize: 12, display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 2 }}>
                  <code>{item.prefix}••••••••</code>
                  <span>발급: {new Date(item.createdAt).toLocaleDateString()}</span>
                  <span>마지막 사용: {item.lastUsedAt ? new Date(item.lastUsedAt).toLocaleString() : '사용 기록 없음'}</span>
                </div>
              </div>
              <button
                type="button"
                className="btn"
                style={{ color: 'var(--danger)' }}
                onClick={() => handleRevoke(item)}
              >
                <Trash2 size={14} /> 폐기
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
