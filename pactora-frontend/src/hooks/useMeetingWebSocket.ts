'use client';
import { useEffect, useRef, useCallback } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useMeetingStore } from '@/store/meetingStore';
import { getMeetingWSUrl } from '@/lib/api';
import { WSMessage } from '@/types';

export function useMeetingWebSocket(meetingId: string | null) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttempts = useRef(0);
  const MAX_RECONNECT = 10;

  const { accessToken } = useAuthStore();
  const effectiveToken = accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') : null);
  const {
    addSegment, updateSegmentTranslation, setAgentStatus, setConnectionState,
    setLastHeartbeat, setCaptureGap, addChatMessage,
    setCatchUpSummary, setShowCatchUp, lastAcknowledgedSequence,
    setLifecycleState, setPartialTranscript,
    enqueueAudio, setBridgeStatus, setLastLatencyMs, setDynamicSuggestions,
  } = useMeetingStore();

  const connect = useCallback(() => {
    if (!meetingId || !effectiveToken) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    setConnectionState('connecting');
    const ws = new WebSocket(getMeetingWSUrl(meetingId));
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttempts.current = 0;
      const latestSeq = useMeetingStore.getState().lastAcknowledgedSequence;
      // Send auth message first
      ws.send(JSON.stringify({
        type: 'auth',
        token: effectiveToken,
        last_sequence: latestSeq,
      }));
      setConnectionState('connected');
    };

    ws.onmessage = (event) => {
      try {
        const msg: WSMessage = JSON.parse(event.data);
        handleMessage(msg);
      } catch (e) {
        console.error('WS parse error:', e);
      }
    };

    ws.onclose = (e) => {
      setConnectionState('disconnected');
      if (e.code !== 1000 && reconnectAttempts.current < MAX_RECONNECT) {
        setConnectionState('reconnecting');
        const delay = Math.min(1000 * 2 ** reconnectAttempts.current, 30000);
        reconnectAttempts.current++;
        reconnectTimer.current = setTimeout(connect, delay);
      }
    };

    ws.onerror = () => {
      console.warn('WebSocket connection interrupted; awaiting reconnect...');
    };
  }, [meetingId, effectiveToken]);

  const handleMessage = useCallback((msg: WSMessage) => {
    switch (msg.type) {
      case 'transcript_segment':
        addSegment(msg as any);
        // Acknowledge sequence
        wsRef.current?.send(JSON.stringify({ type: 'heartbeat_ack', last_sequence: (msg as any).sequence_no }));
        break;

      case 'transcript_translation_updated':
        updateSegmentTranslation(msg as any);
        break;

      case 'translation_started':
        setBridgeStatus('translating', null);
        break;

      case 'translation_completed':
        setBridgeStatus('ready', null);
        if ((msg as any).latency_ms != null) setLastLatencyMs((msg as any).latency_ms);
        break;

      case 'translation_failed':
        setBridgeStatus('error', (msg as any).error || 'Translation failed');
        break;

      case 'translated_caption_received': {
        const cap = msg as any;
        updateSegmentTranslation({
          id: cap.segment_id,
          sequence_no: cap.sequence_no,
          translated_text: cap.translated_text,
          target_language: cap.target_language,
          translations: cap.translations,
          translation_status: cap.translation_status,
          translation_error: cap.translation_error,
        });
        if (cap.latency_ms != null) setLastLatencyMs(cap.latency_ms);
        setBridgeStatus(cap.translation_status === 'failed' ? 'error' : 'ready', cap.translation_error || null);
        break;
      }

      case 'translated_audio_ready': {
        const aud = msg as any;
        enqueueAudio({
          segment_id: aud.segment_id,
          sequence_no: aud.sequence_no ?? 0,
          speaker_name: aud.speaker_name || 'Speaker',
          target_language: aud.target_language,
          audio_url: aud.audio_url,
          total_latency_ms: aud.total_latency_ms ?? 0,
        });
        setBridgeStatus('ready', null);
        break;
      }

      case 'suggestions_updated': {
        const sug = msg as any;
        if (Array.isArray(sug.suggestions)) {
          setDynamicSuggestions(sug.suggestions, sug.updated_at || null, true);
        }
        break;
      }

      case 'agent_status':
        setAgentStatus((msg as any).status);
        if ((msg as any).lifecycle_state) setLifecycleState((msg as any).lifecycle_state);
        break;

      case 'partial_transcript':
        setPartialTranscript({
          speaker_name: (msg as any).speaker_name || 'Unknown speaker',
          source_text: (msg as any).source_text || '',
        });
        break;

      case 'heartbeat':
        setLastHeartbeat((msg as any).timestamp);
        setAgentStatus((msg as any).agent_status as any);
        break;

      case 'chat_answer':
        addChatMessage({
          id: (msg as any).message_id || Date.now().toString(),
          role: 'assistant',
          content: (msg as any).answer,
          timestamp: (msg as any).timestamp,
          source_segments: (msg as any).source_segments,
          has_context: (msg as any).has_context,
          error: (msg as any).error || null,
        });
        break;

      case 'catch_up_ready':
        setCatchUpSummary(msg as any);
        setShowCatchUp(true);
        break;

      case 'moderation_alert':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('nexmeet:moderation_alert', { detail: msg }));
        }
        break;

      case 'participants_updated':
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('nexmeet:participants_updated', { detail: msg }));
        }
        break;

      case 'capture_gap':
        setCaptureGap(true);
        break;

      case 'session_joined':
        const sjMsg = msg as any;
        if (sjMsg.is_reconnect) {
          setConnectionState('connected');
        }
        break;
    }
  }, [addSegment, setAgentStatus, setLastHeartbeat, setCaptureGap, addChatMessage, setCatchUpSummary, setShowCatchUp]);

  const sendMessage = useCallback((data: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  const disconnect = useCallback(() => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    if (wsRef.current) {
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
        wsRef.current.close(1000, 'User disconnected');
      }
      wsRef.current = null;
    }
    setConnectionState('disconnected');
  }, []);

  useEffect(() => {
    if (meetingId && effectiveToken) {
      connect();
    }
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close(1000);
    };
  }, [meetingId, effectiveToken]);

  return { sendMessage, disconnect, reconnect: connect };
}
