export interface User {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: 'traveler' | 'provider' | 'admin';
  created_at: Date;
  updated_at: Date;
}

export interface Experience {
  id: string;
  title: string;
  description: string | null;
  destination: string;
  category: string;
  price: number;
  currency: string;
  duration_minutes: number;
  max_participants: number;
  image_url: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Booking {
  id: string;
  experience_id: string;
  user_id: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  participants: number;
  total_price: number;
  booking_date: Date;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface AuthPayload {
  userId: string;
  email: string;
  role: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
