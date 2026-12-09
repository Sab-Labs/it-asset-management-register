import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { UpdateProfileDto } from './dto/user-request.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UpdateProfileUseCase } from './use-cases/update-profile.use-case';
import { UserQueriesUseCase } from './use-cases/user-queries.use-case';

/** The signed-in user's own record. No permission is needed, and no id is accepted. */
@ApiTags('Profile')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@Controller('profile')
export class ProfileController {
  constructor(
    private readonly queries: UserQueriesUseCase,
    private readonly updateProfile: UpdateProfileUseCase,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Your own account and employee details.' })
  @ApiOkResponse({ type: UserResponseDto })
  async get(@CurrentUser() auth: AuthContext): Promise<UserResponseDto> {
    return new UserResponseDto(await this.queries.getOwnProfile(auth));
  }

  @Patch()
  @ApiOperation({ summary: 'Update your own contact number.' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'NO_EMPLOYEE_RECORD' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Body() body: UpdateProfileDto,
    @Req() request: AppRequest,
  ): Promise<UserResponseDto> {
    return new UserResponseDto(
      await this.updateProfile.execute(auth, body.contactNumber, getRequestOrigin(request)),
    );
  }
}
