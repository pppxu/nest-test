'use client';

import {
  CheckCircleFilled,
  CloseCircleFilled,
  EditOutlined,
  EyeOutlined,
  ReloadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Progress,
  Row,
  Statistic,
  Typography,
} from 'antd';
import type { ReactNode } from 'react';
import Link from 'next/link';
import CardTitle from '@/components/card-title';
import { API_URL } from '@/lib/api';
import { useHealth, useUserStats } from '@/lib/queries';
import { ROLE_LABELS, type UserRole, type UserStats } from '@/lib/types';

const PRACTICE_TIPS = [
  {
    title: '数据库迁移到 PostgreSQL',
    tag: '基础设施',
    desc: '用 Docker 跑 PostgreSQL，把数据库从 SQLite 迁过去',
  },
  {
    title: '个人中心',
    tag: '账号',
    desc: '已完成：修改本人资料与密码，查看登录会话并退出其他会话',
  },
  {
    title: '操作审计',
    tag: '业务',
    desc: '已完成：记录谁修改了什么，管理员分页查询与筛选，不记录密码和令牌',
  },
  {
    title: '接入持续集成',
    tag: 'CI',
    desc: '暂缓：后续用 GitHub Actions 调用 pnpm verify，先稳定本地验证回路',
  },
];

type KpiTone = 'primary' | 'success' | 'accent' | 'neutral';

const KPI_CARDS: {
  key: keyof UserStats;
  label: string;
  foot: string;
  tone: KpiTone;
  icon: ReactNode;
}[] = [
  {
    key: 'total',
    label: '用户总数',
    foot: '已注册账号合计',
    tone: 'primary',
    icon: <TeamOutlined />,
  },
  {
    key: 'admin',
    label: '管理员',
    foot: '拥有全部权限',
    tone: 'success',
    icon: <SafetyCertificateOutlined />,
  },
  {
    key: 'editor',
    label: '编辑',
    foot: '用户列表与统计只读',
    tone: 'accent',
    icon: <EditOutlined />,
  },
  {
    key: 'viewer',
    label: '访客',
    foot: '只读访问',
    tone: 'neutral',
    icon: <EyeOutlined />,
  },
];

const ROLE_ROWS: { role: UserRole; color: string; icon: ReactNode }[] = [
  { role: 'admin', color: '#1E40AF', icon: <SafetyCertificateOutlined /> },
  { role: 'editor', color: '#3B82F6', icon: <EditOutlined /> },
  { role: 'viewer', color: '#94A3B8', icon: <EyeOutlined /> },
];

function percent(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

export default function DashboardPage() {
  const statsQuery = useUserStats();
  const healthQuery = useHealth();
  const stats = statsQuery.data;
  const total = stats?.total ?? 0;

  return (
    <>
      {statsQuery.isError && (
        <Alert
          type="error"
          showIcon
          title={
            statsQuery.error instanceof Error
              ? statsQuery.error.message
              : '统计数据加载失败'
          }
        />
      )}

      <Row gutter={[16, 16]}>
        {KPI_CARDS.map((card) => (
          <Col key={card.key} xs={12} lg={6}>
            <Card loading={statsQuery.isPending} className="kpi-card">
              <div className="kpi-head">
                <span
                  className={`kpi-icon kpi-icon--${card.tone}`}
                  aria-hidden="true"
                >
                  {card.icon}
                </span>
                <span className="kpi-label">{card.label}</span>
              </div>
              <Statistic
                className="kpi-value"
                value={stats ? stats[card.key] : 0}
                styles={{
                  content: {
                    fontSize: 30,
                    fontWeight: 600,
                    lineHeight: 1.1,
                    letterSpacing: '-0.02em',
                  },
                }}
              />
              <div className="kpi-foot">{card.foot}</div>
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            loading={statsQuery.isPending}
            title={
              <CardTitle title="用户角色分布" subtitle="按角色统计的账号数量与占比" />
            }
            extra={
              <Link href="/users" className="link-more">
                查看全部
                <RightOutlined />
              </Link>
            }
          >
            {ROLE_ROWS.map((row) => {
              const count = stats ? stats[row.role] : 0;
              const pct = percent(count, total);
              return (
                <div key={row.role} className="role-row">
                  <span className="role-row-name">
                    {row.icon}
                    {ROLE_LABELS[row.role]}
                  </span>
                  <Progress
                    percent={pct}
                    showInfo={false}
                    strokeColor={row.color}
                    size="small"
                    aria-label={`${ROLE_LABELS[row.role]} ${count} 个，占 ${pct}%`}
                  />
                  <span className="role-row-pct">
                    <strong>{count}</strong> · {pct}%
                  </span>
                </div>
              );
            })}
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            title={<CardTitle title="接口状态" subtitle="后端 /health 探活结果" />}
            extra={
              <Button
                size="small"
                icon={<ReloadOutlined />}
                loading={healthQuery.isFetching}
                onClick={() => void healthQuery.refetch()}
              >
                重新检查
              </Button>
            }
          >
            {healthQuery.isError ? (
              <div className="status-row">
                <span
                  className="status-icon status-icon--error"
                  aria-hidden="true"
                >
                  <CloseCircleFilled />
                </span>
                <div>
                  <div className="status-title">API 不可用</div>
                  <div className="status-time">
                    {healthQuery.error instanceof Error
                      ? healthQuery.error.message
                      : '请求失败'}
                  </div>
                </div>
              </div>
            ) : healthQuery.data ? (
              <div className="status-row">
                <span className="status-icon status-icon--ok" aria-hidden="true">
                  <CheckCircleFilled />
                </span>
                <div>
                  <div className="status-title">API 正常</div>
                  <div className="status-time">
                    最近检查{' '}
                    {new Date(healthQuery.data.time).toLocaleString('zh-CN')}
                  </div>
                </div>
              </div>
            ) : (
              <Typography.Text type="secondary">检查中…</Typography.Text>
            )}

            <Descriptions
              column={{ xs: 1, sm: 2 }}
              size="small"
              colon={false}
              style={{ marginTop: 16 }}
            >
              <Descriptions.Item label="后端地址">
                <Typography.Text code>{API_URL}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="运行环境">
                {process.env.NEXT_PUBLIC_APP_ENV ?? 'development'}
              </Descriptions.Item>
              <Descriptions.Item label="鉴权方式">
                Access / Refresh · HttpOnly Cookie
              </Descriptions.Item>
              <Descriptions.Item label="健康检查">
                <Typography.Text code>GET /health</Typography.Text>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>

      <Card
        title={
          <CardTitle title="练习路线" subtitle="个人中心与操作审计已完成，下一步可练习数据库迁移到 PostgreSQL" />
        }
      >
        <ol className="roadmap">
          {PRACTICE_TIPS.map((tip, index) => (
            <li key={tip.title} className="roadmap-item">
              <span className="roadmap-no" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div>
                <div className="roadmap-title">
                  {tip.title}
                  <span className="roadmap-tag">{tip.tag}</span>
                </div>
                <p className="roadmap-desc">{tip.desc}</p>
              </div>
              <RightOutlined className="roadmap-chevron" aria-hidden="true" />
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
