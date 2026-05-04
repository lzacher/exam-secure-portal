/**
 * Autenticação local para VPS (sem OAuth Manus).
 * Usa bcryptjs para hash de senhas e JWT (jose) para sessões.
 * 
 * Compatível com o sdk.ts existente — usa os mesmos cookies e JWT_SECRET.
 */
import bcrypt from "bcryptjs";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

const BCRYPT_ROUNDS = 12;

/**
 * Cria um hash bcrypt de uma senha.
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * Verifica se uma senha corresponde ao hash armazenado.
 */
export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Registra as rotas de autenticação local no Express.
 * Substitui as rotas OAuth do Manus.
 * 
 * POST /api/auth/login  — login com email + senha
 * POST /api/auth/logout — logout (limpa cookie)
 */
export function registerLocalAuthRoutes(app: Express) {
  // Login com email + senha
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    const { email, password } = req.body as {
      email?: string;
      password?: string;
    };

    if (!email || !password) {
      res.status(400).json({ error: "Email e senha são obrigatórios." });
      return;
    }

    try {
      // Buscar usuário pelo email
      const user = await db.getUserByEmail(email.toLowerCase().trim());
      if (!user) {
        res.status(401).json({ error: "Email ou senha inválidos." });
        return;
      }

      // Verificar se o usuário tem senha local configurada
      if (!user.passwordHash) {
        res.status(401).json({
          error: "Este usuário não possui senha local configurada.",
        });
        return;
      }

      // Verificar a senha
      const passwordValid = await verifyPassword(password, user.passwordHash);
      if (!passwordValid) {
        res.status(401).json({ error: "Email ou senha inválidos." });
        return;
      }

      // Criar token de sessão JWT (reutiliza o mesmo mecanismo do sdk.ts)
      const sessionToken = await sdk.signSession(
        {
          openId: user.openId,
          appId: "local",
          name: user.name || user.email || "Admin",
        },
        { expiresInMs: ONE_YEAR_MS }
      );

      // Atualizar lastSignedIn
      await db.upsertUser({
        openId: user.openId,
        lastSignedIn: new Date(),
      });

      // Definir cookie de sessão
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, {
        ...cookieOptions,
        maxAge: ONE_YEAR_MS,
      });

      res.json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
    } catch (error) {
      console.error("[LocalAuth] Login error:", error);
      res.status(500).json({ error: "Erro interno ao processar login." });
    }
  });

  // Logout
  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    res.json({ success: true });
  });
}
