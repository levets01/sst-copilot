export interface WhatsAppWebhookPayload {
  object: string;
  entry?: Array<{
    id: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        messages?: WhatsAppIncomingMessage[];
      };
    }>;
  }>;
}

export interface WhatsAppIncomingMessage {
  from: string;
  id: string;
  timestamp: string;
  type: 'text' | 'audio' | 'image' | string;
  text?: {
    body: string;
  };
  audio?: {
    id: string;
    mime_type?: string;
    voice?: boolean;
  };
  image?: {
    id: string;
    mime_type?: string;
    sha256?: string;
    caption?: string;
  };
}

export interface SafetyReportJobPayload {
  reportId: string;
  organizationId: string;
  workerId: string;
  workerPhone: string;
  sourceChannel:
    | 'WHATSAPP_TEXT'
    | 'WHATSAPP_AUDIO'
    | 'WHATSAPP_IMAGE'
    | 'WEB_SIMULATOR';
  rawText?: string;
  whatsappMediaId?: string;
  localMediaKey?: string;
  mediaMimeType?: string;
  sendWhatsAppReply: boolean;
}
