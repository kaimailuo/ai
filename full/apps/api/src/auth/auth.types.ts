import type { AppRole } from "@fullstack/shared";

export interface JwtAccessPayload {
	sub: number;
	email: string;
	role: AppRole;
	tokenType: "access";
}

export interface JwtRefreshPayload {
	sub: number;
	email: string;
	role: AppRole;
	jti: string;
	tokenType: "refresh";
}

export interface RequestUser {
	id: number;
	email: string;
	role: AppRole;
}
