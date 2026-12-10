import { Module } from '@nestjs/common';
import { StorageService } from '../../common/storage.service.js';
import { UsersService } from './users.service.js';

@Module({
  providers: [UsersService, StorageService],
  exports: [UsersService],
})
export class UsersModule {}
