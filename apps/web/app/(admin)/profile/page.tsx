'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert, App as AntdApp, Button, Card, Col, Descriptions, Form, Input,
  Popconfirm, Row, Space, Table, Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import CardTitle from '@/components/card-title';
import {
  useChangePassword, useLoginSessions, useProfile, useRevokeOtherSessions, useUpdateProfile,
} from '@/lib/queries';
import { passwordSchema, profileSchema, type PasswordFormValues, type ProfileFormValues } from '@/lib/schemas';
import { ROLE_LABELS, type LoginSession } from '@/lib/types';

export default function ProfilePage() {
  const router = useRouter();
  const client = useQueryClient();
  const { message } = AntdApp.useApp();
  const profile = useProfile();
  const sessions = useLoginSessions();
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const revokeOthers = useRevokeOtherSessions();
  const [profileError, setProfileError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: profile.data?.name ?? '' },
  });
  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  async function saveProfile(values: ProfileFormValues) {
    setProfileError('');
    try {
      const user = await updateProfile.mutateAsync(values);
      profileForm.reset({ name: user.name });
      message.success('资料已更新');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : '保存失败');
    }
  }

  async function savePassword(values: PasswordFormValues) {
    setPasswordError('');
    try {
      await changePassword.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset();
      message.success('密码已修改，请重新登录');
      client.clear();
      router.replace('/login');
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : '修改密码失败');
    }
  }

  async function logoutOthers() {
    setSessionError('');
    try {
      await revokeOthers.mutateAsync();
      message.success('已退出其他会话');
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : '退出其他会话失败');
    }
  }

  const columns: ColumnsType<LoginSession> = [
    {
      title: '登录会话',
      dataIndex: 'id',
      render: (id: string, session) => (
        <Space wrap>
          <span>{id.slice(0, 8)}</span>
          {session.current && <Tag color="blue">当前会话</Tag>}
        </Space>
      ),
    },
    { title: '登录时间', dataIndex: 'createdAt', render: (value: string) => new Date(value).toLocaleString('zh-CN') },
    { title: '到期时间', dataIndex: 'expiresAt', render: (value: string) => new Date(value).toLocaleString('zh-CN') },
  ];
  const hasOthers = sessions.data?.some((session) => !session.current) ?? false;

  return (
    <>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title={<CardTitle title="本人资料" subtitle="仅修改自己的姓名，账号与角色不可在此修改" />}>
            <Descriptions column={1} size="small" style={{ marginBottom: 16 }}>
              <Descriptions.Item label="用户名">{profile.data?.username}</Descriptions.Item>
              <Descriptions.Item label="角色">{profile.data && ROLE_LABELS[profile.data.role]}</Descriptions.Item>
            </Descriptions>
            <form onSubmit={profileForm.handleSubmit(saveProfile)} noValidate>
              <Controller
                name="name"
                control={profileForm.control}
                render={({ field, fieldState }) => (
                  <Form.Item
                    label="姓名" htmlFor="profile-name"
                    validateStatus={fieldState.error ? 'error' : undefined}
                    help={fieldState.error?.message}
                  >
                    <Input {...field} id="profile-name" autoComplete="name" maxLength={30} aria-invalid={!!fieldState.error} />
                  </Form.Item>
                )}
              />
              {profileError && <Alert type="error" showIcon title={profileError} style={{ marginBottom: 16 }} />}
              <Button type="primary" htmlType="submit" loading={profileForm.formState.isSubmitting}>保存资料</Button>
            </form>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title={<CardTitle title="修改密码" subtitle="修改成功后所有会话失效，需要使用新密码重新登录" />}>
            <form onSubmit={passwordForm.handleSubmit(savePassword)} noValidate>
              <Controller
                name="currentPassword" control={passwordForm.control}
                render={({ field, fieldState }) => (
                  <Form.Item label="原密码" htmlFor="current-password" validateStatus={fieldState.error ? 'error' : undefined} help={fieldState.error?.message}>
                    <Input.Password {...field} id="current-password" autoComplete="current-password" aria-invalid={!!fieldState.error} />
                  </Form.Item>
                )}
              />
              <Controller
                name="newPassword" control={passwordForm.control}
                render={({ field, fieldState }) => (
                  <Form.Item label="新密码" htmlFor="new-password" validateStatus={fieldState.error ? 'error' : undefined} help={fieldState.error?.message}>
                    <Input.Password {...field} id="new-password" autoComplete="new-password" placeholder="至少 6 个字符" aria-invalid={!!fieldState.error} />
                  </Form.Item>
                )}
              />
              <Controller
                name="confirmPassword" control={passwordForm.control}
                render={({ field, fieldState }) => (
                  <Form.Item label="确认新密码" htmlFor="confirm-password" validateStatus={fieldState.error ? 'error' : undefined} help={fieldState.error?.message}>
                    <Input.Password {...field} id="confirm-password" autoComplete="new-password" aria-invalid={!!fieldState.error} />
                  </Form.Item>
                )}
              />
              {passwordError && <Alert type="error" showIcon title={passwordError} style={{ marginBottom: 16 }} />}
              <Button htmlType="submit" loading={passwordForm.formState.isSubmitting}>修改密码并重新登录</Button>
            </form>
          </Card>
        </Col>
      </Row>
      <Card
        title={<CardTitle title="登录会话" subtitle="仅显示本人未撤销且未过期的会话；会话编号不是登录凭据" />}
        extra={
          <Space wrap>
            <Button onClick={() => void sessions.refetch()} loading={sessions.isFetching}>刷新会话</Button>
            <Popconfirm
              title="确定退出其他登录会话？" description="当前会话将保留，其他会话需重新登录。"
              okText="退出其他会话" cancelText="取消" onConfirm={logoutOthers} disabled={!hasOthers || revokeOthers.isPending}
            >
              <Button danger disabled={!hasOthers} loading={revokeOthers.isPending}>退出其他会话</Button>
            </Popconfirm>
          </Space>
        }
      >
        {sessions.isError && <Alert type="error" showIcon title={sessions.error.message} style={{ marginBottom: 16 }} />}
        {sessionError && <Alert type="error" showIcon title={sessionError} style={{ marginBottom: 16 }} />}
        <Table<LoginSession>
          rowKey="id" columns={columns} dataSource={sessions.data ?? []} loading={sessions.isFetching}
          size="middle" pagination={{ pageSize: 5, showSizeChanger: false }} scroll={{ x: 560 }}
          locale={{ emptyText: '暂无有效会话，点击刷新会话重试' }}
        />
      </Card>
    </>
  );
}
