'use client';

import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { apiFetch } from '@/lib/api';
import { loginSchema, type LoginFormValues } from '@/lib/schemas';
import type { LoginResult } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState('');
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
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
      <Card className="login-card">
        <Typography.Title level={3} style={{ textAlign: 'center', marginBottom: 4 }}>
          Admin Lab
        </Typography.Title>
        <Typography.Paragraph
          type="secondary"
          style={{ textAlign: 'center', marginBottom: 24 }}
        >
          全栈学习后台 · Next.js + NestJS
        </Typography.Paragraph>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Controller
            control={control}
            name="username"
            render={({ field, fieldState }) => (
              <Form.Item
                label="用户名"
                htmlFor="login-username"
                validateStatus={fieldState.error ? 'error' : undefined}
                help={fieldState.error?.message}
              >
                <Input
                  {...field}
                  id="login-username"
                  prefix={<UserOutlined />}
                  autoComplete="username"
                  size="large"
                  aria-invalid={fieldState.error ? 'true' : undefined}
                />
              </Form.Item>
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field, fieldState }) => (
              <Form.Item
                label="密码"
                htmlFor="login-password"
                validateStatus={fieldState.error ? 'error' : undefined}
                help={fieldState.error?.message}
              >
                <Input.Password
                  {...field}
                  id="login-password"
                  prefix={<LockOutlined />}
                  autoComplete="current-password"
                  size="large"
                  aria-invalid={fieldState.error ? 'true' : undefined}
                />
              </Form.Item>
            )}
          />

          {serverError && (
            <Alert
              type="error"
              showIcon
              title={serverError}
              style={{ marginBottom: 16 }}
            />
          )}

          <Button
            type="primary"
            htmlType="submit"
            block
            size="large"
            loading={isSubmitting}
          >
            {isSubmitting ? '登录中…' : '登录'}
          </Button>
          <Typography.Paragraph
            type="secondary"
            style={{ textAlign: 'center', marginTop: 16, marginBottom: 0, fontSize: 12 }}
          >
            演示账号：admin / admin123
          </Typography.Paragraph>
        </form>
      </Card>
    </main>
  );
}
