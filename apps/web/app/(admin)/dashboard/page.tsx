'use client';

import { Alert, Card, Col, List, Row, Statistic, Typography } from 'antd';
import { useHealth, useUserStats } from '@/lib/queries';

const PRACTICE_TIPS = [
  '用 Docker 跑 PostgreSQL，把数据库从 SQLite 迁过去',
  '给登录加上 refresh token / 更细粒度的权限点',
  '补前端组件测试与 Playwright E2E，覆盖登录与用户管理主流程',
  '由 OpenAPI 生成接口文档与类型，进一步减少手写契约',
];

export default function DashboardPage() {
  const statsQuery = useUserStats();
  const healthQuery = useHealth();
  const stats = statsQuery.data;

  const errorMessage =
    statsQuery.error instanceof Error
      ? statsQuery.error.message
      : healthQuery.error instanceof Error
        ? healthQuery.error.message
        : '';

  const cards = [
    { title: '用户总数', value: stats?.total },
    { title: '管理员', value: stats?.admin },
    { title: '编辑', value: stats?.editor },
    { title: '访客', value: stats?.viewer },
  ];

  return (
    <>
      <Row gutter={[16, 16]}>
        {cards.map((card) => (
          <Col key={card.title} xs={12} md={6}>
            <Card loading={statsQuery.isPending}>
              <Statistic title={card.title} value={card.value ?? 0} />
            </Card>
          </Col>
        ))}
      </Row>

      <Card title="接口状态">
        {errorMessage ? (
          <Alert type="error" showIcon title={errorMessage} />
        ) : healthQuery.data ? (
          <Alert
            type="success"
            showIcon
            title={`API 正常 · 最近检查 ${new Date(healthQuery.data.time).toLocaleString('zh-CN')}`}
          />
        ) : (
          <Typography.Text type="secondary">检查中…</Typography.Text>
        )}
      </Card>

      <Card title="练习路线">
        <List
          size="small"
          split={false}
          dataSource={PRACTICE_TIPS}
          renderItem={(item) => <List.Item>· {item}</List.Item>}
        />
      </Card>
    </>
  );
}
