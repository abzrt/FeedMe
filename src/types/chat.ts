export interface ChatUser {
  id: string;
  email: string;
  name: string;
  publicKey: string | null;
}

export interface RoomMember {
  id: string;
  roomId: string;
  userId: string;
  user: ChatUser;
}

export interface ChatRoom {
  id: string;
  inviteCode: string;
  defaultTtl: number;
  createdAt: string;
  updatedAt: string;
  members: RoomMember[];
  messages?: Array<{
    id: string;
    type: string;
    createdAt: string;
    senderId: string;
  }>;
}

export interface MediaMeta {
  id: string;
  mimeType: string;
  iv: string;
  size: number;
  duration: number | null;
}

export interface EncryptedMessage {
  id: string;
  roomId: string;
  senderId: string;
  type: "text" | "image" | "audio" | "video";
  ciphertext: string;
  iv: string;
  mediaId: string | null;
  ttlSeconds: number;
  expiresAt: string | null;
  createdAt: string;
  sender: {
    id: string;
    name: string;
    email: string;
  };
  media: MediaMeta | null;
}
