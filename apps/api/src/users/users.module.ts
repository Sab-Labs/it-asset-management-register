import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProfileController } from './profile.controller';
import { CreateUserUseCase } from './use-cases/create-user.use-case';
import { ResetUserPasswordUseCase } from './use-cases/reset-user-password.use-case';
import { SetUserRolesUseCase } from './use-cases/set-user-roles.use-case';
import { SetUserStatusUseCase } from './use-cases/set-user-status.use-case';
import { UpdateProfileUseCase } from './use-cases/update-profile.use-case';
import { UpdateUserUseCase } from './use-cases/update-user.use-case';
import { UserQueriesUseCase } from './use-cases/user-queries.use-case';
import { UserRepository } from './user.repository';
import { UsersController } from './users.controller';

@Module({
  imports: [AuthModule],
  controllers: [UsersController, ProfileController],
  providers: [
    UserRepository,
    UserQueriesUseCase,
    CreateUserUseCase,
    UpdateUserUseCase,
    SetUserStatusUseCase,
    SetUserRolesUseCase,
    ResetUserPasswordUseCase,
    UpdateProfileUseCase,
  ],
})
export class UsersModule {}
