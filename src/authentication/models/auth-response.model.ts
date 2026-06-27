import { User } from '../../users/entities/user.entity';

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  token_type: string;
}

export interface AuthResponse extends TokenResponse {
  user: User;
}
