'use client';

import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Input,
  Result,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useEffect, useState } from 'react';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from '@admin-lab/shared';
import CardTitle from '@/components/card-title';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_TARGET_TYPE_LABELS,
  formatAuditChange,
} from '@/lib/audit';
import { useAuditLogs, useProfile, type AuditLogsQuery } from '@/lib/queries';
import type { AuditAction, AuditLog } from '@/lib/types';

const ACTION_OPTIONS = AUDIT_ACTIONS.map((action) => ({
  value: action,
  label: AUDIT_ACTION_LABELS[action],
}));

const TARGET_TYPE_OPTIONS = AUDIT_TARGET_TYPES.map((type) => ({
  value: type,
  label: AUDIT_TARGET_TYPE_LABELS[type],
}));

// 动作标签配色与现有角色标签保持同一套语义：新增绿、修改蓝、删除红、敏感操作橙
const ACTION_TAG_COLORS: Record<AuditAction, string> = {
  'user.create': 'green',
  'user.update': 'blue',
  'user.delete': 'red',
  'profile.update': 'blue',
  'password.change': 'orange',
  'session.revoke_others': 'default',
  'product.create': 'green',
  'product.update': 'blue',
  'product.delete': 'red',
  'warehouse.create': 'green',
  'warehouse.update': 'blue',
  'warehouse.delete': 'red',
  'stock_order.create': 'blue',
  'stock_order.complete': 'green',
  'stock_order.cancel': 'orange',
};

export default function AuditPage() {
  const profileQuery = useProfile();
  const canRead = profileQuery.data?.permissions.includes('audit:read') ?? false;
  const [filter, setFilter] = useState<AuditLogsQuery>({
    page: 1,
    pageSize: 10,
    action: '',
    targetType: '',
    actor: '',
  });
  const [actorInput, setActorInput] = useState('');
  const auditQuery = useAuditLogs(filter, canRead);

  // 操作者输入防抖 300ms，写入筛选条件并回到第一页
  useEffect(() => {
    const timer = setTimeout(() => {
      const nextActor = actorInput.trim();
      setFilter((prev) =>
        prev.actor === nextActor
          ? prev
          : { ...prev, actor: nextActor, page: 1 },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [actorInput]);

  if (!canRead) {
    return (
      <Card>
        <Result
          status="403"
          title="无权查看操作审计"
          subTitle="仅拥有审计查看权限的管理员可以查看操作记录"
        />
      </Card>
    );
  }

  const columns: ColumnsType<AuditLog> = [
    {
      title: '时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 180,
      render: (value: string) => new Date(value).toLocaleString('zh-CN'),
    },
    {
      title: '操作者',
      dataIndex: 'actorUsername',
      key: 'actorUsername',
      width: 140,
    },
    {
      title: '动作',
      dataIndex: 'action',
      key: 'action',
      width: 140,
      render: (action: AuditAction) => (
        <Tag color={ACTION_TAG_COLORS[action]}>{AUDIT_ACTION_LABELS[action]}</Tag>
      ),
    },
    {
      title: '操作对象',
      key: 'target',
      width: 180,
      render: (_, entry) => (
        <Space size={6}>
          <Tag>{AUDIT_TARGET_TYPE_LABELS[entry.targetType]}</Tag>
          <span>{entry.targetLabel}</span>
        </Space>
      ),
    },
    {
      title: '变更内容',
      key: 'changes',
      render: (_, entry) =>
        entry.changes.length > 0 ? (
          <Space orientation="vertical" size={2}>
            {entry.changes.map((change, index) => (
              <Typography.Text key={`${change.field}-${index}`}>
                {formatAuditChange(change)}
              </Typography.Text>
            ))}
          </Space>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <Card
      title={
        <CardTitle
          title="审计日志"
          subtitle="不记录密码、令牌或密码哈希"
        />
      }
      extra={
        <Button
          icon={<ReloadOutlined />}
          loading={auditQuery.isFetching}
          onClick={() => void auditQuery.refetch()}
        >
          刷新
        </Button>
      }
    >
      <Space wrap style={{ marginBottom: 16 }}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索操作者用户名"
          aria-label="搜索操作者用户名"
          value={actorInput}
          onChange={(event) => setActorInput(event.target.value)}
          style={{ width: 220 }}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="全部动作"
          aria-label="按动作筛选"
          value={filter.action || undefined}
          options={ACTION_OPTIONS}
          onChange={(value) =>
            setFilter((prev) => ({
              ...prev,
              action: (value ?? '') as AuditLogsQuery['action'],
              page: 1,
            }))
          }
          style={{ width: 170 }}
        />
        <Select
          allowClear
          placeholder="全部对象类型"
          aria-label="按对象类型筛选"
          value={filter.targetType || undefined}
          options={TARGET_TYPE_OPTIONS}
          onChange={(value) =>
            setFilter((prev) => ({
              ...prev,
              targetType: (value ?? '') as AuditLogsQuery['targetType'],
              page: 1,
            }))
          }
          style={{ width: 160 }}
        />
      </Space>

      {auditQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={
            auditQuery.error instanceof Error
              ? auditQuery.error.message
              : '加载失败'
          }
          style={{ marginBottom: 12 }}
        />
      )}

      <Table<AuditLog>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={auditQuery.data?.items ?? []}
        loading={auditQuery.isFetching}
        scroll={{ x: 900 }}
        locale={{ emptyText: '暂无操作审计记录' }}
        pagination={{
          current: filter.page,
          pageSize: filter.pageSize,
          total: auditQuery.data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [5, 10, 20],
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) =>
            setFilter((prev) => ({ ...prev, page, pageSize })),
        }}
      />
    </Card>
  );
}
