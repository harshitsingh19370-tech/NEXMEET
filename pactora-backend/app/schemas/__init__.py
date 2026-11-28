import uuid
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, EmailStr, field_validator


# ---- Auth Schemas ----
class UserRegister(BaseModel):
    name: str
    email: EmailStr
    password: str
    preferred_language: str = "en"


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


# ---- User Schemas ----
class UserOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    preferred_language: str
    role: str
    workspace_id: Optional[uuid.UUID]
    created_at: datetime

    class Config:
        from_attributes = True


class UserUpdate(BaseModel):
    name: Optional[str] = None
    preferred_language: Optional[str] = None


# ---- Meeting Schemas ----
class MeetingCreate(BaseModel):
    meeting_url: str
    title: Optional[str] = "Untitled Meeting"


class MeetingOut(BaseModel):
    id: uuid.UUID
    provider: str
    meeting_url: str
    external_meeting_id: Optional[str]
    title: str
    host_user_id: uuid.UUID
    status: str
    consent_status: str
    start_time: Optional[datetime]
    end_time: Optional[datetime]
    created_at: datetime

    class Config:
        from_attributes = True


class AgentStatusOut(BaseModel):
    agent_status: str
    heartbeat_at: Optional[datetime]
    capture_gap: bool
    gap_start: Optional[datetime]
    gap_end: Optional[datetime]


class MeetingWithAgentOut(MeetingOut):
    agent: Optional[AgentStatusOut]


# ---- Transcript Schemas ----
class TranscriptSegmentOut(BaseModel):
    id: uuid.UUID
    sequence_no: int
    start_time: datetime
    end_time: datetime
    speaker_id: str
    speaker_name: str
    source_language: str
    source_text: str
    translations: Dict[str, str]
    confidence: float
    is_final: bool

    class Config:
        from_attributes = True


# ---- Chat Schemas ----
class ChatRequest(BaseModel):
    question: str
    meeting_id: uuid.UUID


class ChatResponse(BaseModel):
    answer: str
    source_segments: List[Dict[str, Any]]
    has_context: bool


# ---- Catch-up Schemas ----
class CatchUpRequest(BaseModel):
    from_sequence: int
    to_sequence: Optional[int] = None
    window_minutes: int = 5


class SpeakerTimelineEntry(BaseModel):
    speaker: str
    from_time: str
    to_time: str
    summary: str
    topics: List[str] = []


class CatchUpOut(BaseModel):
    id: uuid.UUID
    from_sequence: int
    to_sequence: int
    missed_duration_seconds: int
    summary: str
    topics: List[str]
    decisions: List[str]
    action_items: List[Dict[str, Any]]
    speaker_timeline: List[Dict[str, Any]]
    generated_at: datetime

    class Config:
        from_attributes = True


# ---- MoM Schemas ----
class MoMOut(BaseModel):
    id: uuid.UUID
    meeting_id: uuid.UUID
    summary: str
    topics: List[str]
    decisions: List[Dict[str, Any]]
    action_items: List[Dict[str, Any]]
    is_reviewed: bool
    is_shared: bool
    generated_at: datetime

    class Config:
        from_attributes = True


class MoMUpdate(BaseModel):
    summary: Optional[str] = None
    decisions: Optional[List[Dict[str, Any]]] = None
    action_items: Optional[List[Dict[str, Any]]] = None
    is_reviewed: Optional[bool] = None
    is_shared: Optional[bool] = None


# ---- Action Item Schemas ----
class ActionItemOut(BaseModel):
    id: uuid.UUID
    title: str
    owner: Optional[str]
    due_date: Optional[str]
    status: str
    source_segment_ids: List[str]
    created_at: datetime

    class Config:
        from_attributes = True


class ActionItemUpdate(BaseModel):
    title: Optional[str] = None
    owner: Optional[str] = None
    due_date: Optional[str] = None
    status: Optional[str] = None
