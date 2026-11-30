import { Module } from '@nestjs/common';
import { TechniciansController } from './technicians.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [TechniciansController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
