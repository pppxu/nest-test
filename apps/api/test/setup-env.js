// 在 AppModule / ConfigModule 加载前设置，ConfigModule 不会覆盖已存在的环境变量
process.env.DATABASE_URL = 'file:./dev.test.db';
process.env.JWT_SECRET = 'test-secret';
