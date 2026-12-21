'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { apiFetch } from '@/lib/api';
import { loginSchema, type LoginFormValues } from '@/lib/schemas';
import type { LoginResult } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: 'admin', password: 'admin123' },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError('');
    try {
      // 登录成功后后端把 JWT 写进 HttpOnly Cookie，前端不再接触 token
      await apiFetch<LoginResult>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      router.replace('/dashboard');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : '登录失败');
    }
  }

  return (
    <main className="login-screen">
      <form
        className="login-card"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
      >
        <h1>Admin Lab</h1>
        <p className="login-subtitle">全栈学习后台 · Next.js + NestJS</p>

        <label className="field">
          <span>用户名</span>
          <input
            {...register('username')}
            autoComplete="username"
            aria-invalid={errors.username ? 'true' : undefined}
          />
          {errors.username && (
            <p className="field-error">{errors.username.message}</p>
          )}
        </label>

        <label className="field">
          <span>密码</span>
          <input
            type="password"
            {...register('password')}
            autoComplete="current-password"
            aria-invalid={errors.password ? 'true' : undefined}
          />
          {errors.password && (
            <p className="field-error">{errors.password.message}</p>
          )}
        </label>

        {serverError && <p className="error">{serverError}</p>}

        <button className="btn btn-primary btn-block" disabled={isSubmitting}>
          {isSubmitting ? '登录中…' : '登录'}
        </button>
        <p className="hint">演示账号：admin / admin123</p>
      </form>
    </main>
  );
}
