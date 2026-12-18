export type MediaRecord = {
  id: number;
  species_id: number;
  media_type: 'image' | 'video';
  file_url: string;
  caption: string;
  photographer?: string | null;
  license?: string | null;
  source_url?: string | null;
  thumbnail_url?: string | null;
  common_name_en?: string | null;
  scientific_name?: string | null;
  created_at?: string;
};

export type UploadItem = {
  id: string;
  file: File;
  speciesId: string;
  caption: string;
  photographer: string;
  license: string;
  sourceUrl: string;
  status: 'queued' | 'uploading' | 'uploaded' | 'failed';
  error?: string;
};

export type UploadResult = {
  clientId: string;
  fileName: string;
  status: 'uploaded' | 'failed';
  mediaId?: number;
  fileUrl?: string;
  error?: string;
};

export type AuthResponse = {
  clientPrincipal?: {
    userId?: string;
    userDetails?: string;
    userRoles?: string[];
  } | null;
  userId?: string;
  userDetails?: string;
  userRoles?: string[];
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
};

export type ChatLanguage = 'auto' | 'english' | 'tamil';

export type ChatSession = {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
};
