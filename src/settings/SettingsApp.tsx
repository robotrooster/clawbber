import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Text,
  Input,
  Button,
  Divider,
  Switch,
} from '@jappyjan/even-realities-ui';

declare global {
  interface Window {
    flutter_inappwebview?: {
      callHandler: (name: string, ...args: any[]) => Promise<any>;
    };
  }
}

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const DEFAULT_SERVER_URL = 'ws://localhost:3848';

const AGENTS = [
  { id: 'general', name: 'General', description: 'General-purpose assistant (Claude Sonnet)' },
  { id: 'coder', name: 'Coder', description: 'Code analysis and programming help' },
  { id: 'writer', name: 'Writer', description: 'Writing, editing, and content creation' },
  { id: 'researcher', name: 'Researcher', description: 'Research, fact-checking, and analysis' },
];

async function getLocalStorage(key: string): Promise<string | null> {
  if (window.flutter_inappwebview) {
    try {
      const result = await window.flutter_inappwebview.callHandler(
        'evenAppMessage',
        JSON.stringify({ method: 'getLocalStorage', params: { key } })
      );
      return result || null;
    } catch {
      return null;
    }
  }
  return localStorage.getItem(key);
}

async function setLocalStorageValue(key: string, value: string): Promise<void> {
  if (window.flutter_inappwebview) {
    try {
      await window.flutter_inappwebview.callHandler(
        'evenAppMessage',
        JSON.stringify({ method: 'setLocalStorage', params: { key, value } })
      );
    } catch {}
  }
  localStorage.setItem(key, value);
}

export function SettingsApp() {
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [savedUrl, setSavedUrl] = useState(DEFAULT_SERVER_URL);
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [enabledAgents, setEnabledAgents] = useState<Record<string, boolean>>(
    Object.fromEntries(AGENTS.map(a => [a.id, true]))
  );

  useEffect(() => {
    async function loadSettings() {
      const storedUrl = await getLocalStorage('clawbber_server_url');
      if (storedUrl) {
        setServerUrl(storedUrl);
        setSavedUrl(storedUrl);
      }

      const storedAgents = await getLocalStorage('clawbber_agents');
      if (storedAgents) {
        try {
          setEnabledAgents(JSON.parse(storedAgents));
        } catch {}
      }
    }
    loadSettings();
  }, []);

  const testConnection = useCallback(async () => {
    setStatus('connecting');
    setStatusMessage('Testing connection...');

    try {
      const ws = new WebSocket(serverUrl);

      const timeout = setTimeout(() => {
        ws.close();
        setStatus('error');
        setStatusMessage('Connection timeout');
      }, 5000);

      ws.onopen = () => {
        clearTimeout(timeout);
        setStatus('connected');
        setStatusMessage('Connected successfully');
        ws.close();
      };

      ws.onerror = () => {
        clearTimeout(timeout);
        setStatus('error');
        setStatusMessage('Connection failed');
      };
    } catch (e) {
      setStatus('error');
      setStatusMessage(`Error: ${e}`);
    }
  }, [serverUrl]);

  const saveSettings = useCallback(async () => {
    setIsSaving(true);
    try {
      await setLocalStorageValue('clawbber_server_url', serverUrl);
      await setLocalStorageValue('clawbber_agents', JSON.stringify(enabledAgents));
      setSavedUrl(serverUrl);
      setStatusMessage('Settings saved');
    } catch (e) {
      setStatusMessage(`Save failed: ${e}`);
    } finally {
      setIsSaving(false);
    }
  }, [serverUrl, enabledAgents]);

  const toggleAgent = (id: string) => {
    setEnabledAgents(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const hasChanges = serverUrl !== savedUrl;

  return (
    <div style={{ padding: '16px', maxWidth: '480px', margin: '0 auto' }}>
      <Text variant="title-lg" style={{ marginBottom: '8px' }}>
        Clawbber
      </Text>
      <Text variant="body-2" style={{ marginBottom: '24px', opacity: 0.7 }}>
        AI-Powered HUD for G2 Glasses
      </Text>

      <Card style={{ marginBottom: '16px' }}>
        <Text variant="title-2" style={{ marginBottom: '16px' }}>
          Server Connection
        </Text>

        <div style={{ marginBottom: '12px' }}>
          <Text variant="body-2" style={{ marginBottom: '4px' }}>Server URL</Text>
          <Input
            placeholder="ws://hostname:port"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
          />
        </div>

        <Text variant="body-2" style={{ marginBottom: '16px', opacity: 0.6 }}>
          WebSocket URL of your Clawbber server. Use your machine's Tailscale
          hostname for remote access.
        </Text>

        <div style={{ display: 'flex', gap: '8px' }}>
          <Button
            variant="default"
            onClick={testConnection}
            disabled={status === 'connecting'}
          >
            Test Connection
          </Button>
          <Button
            variant="primary"
            onClick={saveSettings}
            disabled={!hasChanges || isSaving}
          >
            {isSaving ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </Card>

      <Card style={{ marginBottom: '16px' }}>
        <Text variant="title-2" style={{ marginBottom: '12px' }}>
          Connection Status
        </Text>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <StatusIndicator status={status} />
          <Text variant="body-1">{getStatusText(status)}</Text>
        </div>

        {statusMessage && (
          <Text variant="body-2" style={{ marginTop: '8px', opacity: 0.7 }}>
            {statusMessage}
          </Text>
        )}
      </Card>

      <Card style={{ marginBottom: '16px' }}>
        <Text variant="title-2" style={{ marginBottom: '16px' }}>
          AI Agents
        </Text>

        {AGENTS.map(agent => (
          <div
            key={agent.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 0',
              borderBottom: '1px solid rgba(255,255,255,0.1)',
            }}
          >
            <div>
              <Text variant="body-1">{agent.name}</Text>
              <Text variant="body-2" style={{ opacity: 0.6 }}>
                {agent.description}
              </Text>
            </div>
            <Switch
              checked={enabledAgents[agent.id] ?? true}
              onChange={() => toggleAgent(agent.id)}
            />
          </div>
        ))}
      </Card>

      <Card>
        <Text variant="title-2" style={{ marginBottom: '12px' }}>
          Quick Setup
        </Text>

        <Text variant="body-2" style={{ marginBottom: '8px' }}>
          1. Start the Clawbber server:
        </Text>
        <code
          style={{
            display: 'block',
            padding: '8px',
            background: '#1a1a1a',
            borderRadius: '4px',
            marginBottom: '12px',
            fontSize: '12px',
          }}
        >
          npm run dev -w packages/clawbber-server
        </code>

        <Text variant="body-2" style={{ marginBottom: '8px' }}>
          2. Set ANTHROPIC_API_KEY and OPENAI_API_KEY in .env
        </Text>

        <Text variant="body-2" style={{ marginBottom: '8px' }}>
          3. Enter the server URL above and tap "Save"
        </Text>

        <Text variant="body-2">
          4. On glasses: Tap to record, tap again to send, double-tap to
          switch agents, scroll down for presets
        </Text>
      </Card>

      <Divider style={{ margin: '24px 0' }} />

      <Text variant="body-2" style={{ textAlign: 'center', opacity: 0.5 }}>
        Clawbber v0.1.0
      </Text>
    </div>
  );
}

function StatusIndicator({ status }: { status: ConnectionStatus }) {
  const colors: Record<ConnectionStatus, string> = {
    disconnected: '#666',
    connecting: '#f59e0b',
    connected: '#22c55e',
    error: '#ef4444',
  };

  return (
    <div
      style={{
        width: '12px',
        height: '12px',
        borderRadius: '50%',
        backgroundColor: colors[status],
      }}
    />
  );
}

function getStatusText(status: ConnectionStatus): string {
  switch (status) {
    case 'disconnected': return 'Not connected';
    case 'connecting': return 'Connecting...';
    case 'connected': return 'Connected';
    case 'error': return 'Connection error';
  }
}
