import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { COST_PATTERN } from '../../assets/asset-rules';
import { EmployeeReferenceDto } from '../../assets/dto/asset.dto';
import { EXPECTED_UPDATED_AT_PROPERTY, Trim, TrimOrNull } from '../../common/master-data';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import { dateOnly, fromDbLicenseType } from '../license-format';
import { LICENSE_STATES, LICENSE_TYPES, MAX_SEATS } from '../license-rules';
import type { LicenseState, LicenseTypeCode } from '../license-rules';
import type { SeatRecord } from '../software-license.repository';
import type { LicenseView, MyLicenseView } from '../use-cases/license-queries.use-case';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NAME_LENGTH = 200;
const SEAT_STATUSES = ['current', 'past'] as const;

/** Optional on create; on edit it must be sent, null to clear it, so nothing is erased by omission. */
const Nullable = (edit: boolean): PropertyDecorator =>
  edit
    ? applyDecorators(
        ValidateIf((_object: object, value: unknown) => value !== null),
        IsDefined(),
      )
    : IsOptional();

const OptionalText = (edit: boolean, maxLength: number, description = ''): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, maxLength, description }),
    TrimOrNull(),
    Nullable(edit),
    IsString(),
    MaxLength(maxLength),
  );

const OptionalDate = (edit: boolean, description: string): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({ type: String, format: 'date', nullable: true, description }),
    Nullable(edit),
    IsString(),
    Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );

function licenseFields(edit: boolean) {
  class LicenseFieldsDto {
    @ApiProperty({ maxLength: MAX_NAME_LENGTH, example: 'Office Suite' })
    @Trim()
    @IsString()
    @IsNotEmpty()
    @MaxLength(MAX_NAME_LENGTH)
    name!: string;

    @OptionalText(edit, 100)
    publisher?: string | null;

    @OptionalText(edit, 200)
    vendor?: string | null;

    @ApiProperty({ enum: LICENSE_TYPES })
    @IsIn(LICENSE_TYPES)
    type!: LicenseTypeCode;

    @ApiProperty({ minimum: 1, maximum: MAX_SEATS })
    @IsInt()
    @Min(1)
    @Max(MAX_SEATS)
    totalSeats!: number;

    @OptionalDate(edit, 'When the licence starts.')
    startDate?: string | null;

    @OptionalDate(edit, 'Required for a subscription; null for a perpetual licence.')
    expiryDate?: string | null;

    @ApiPropertyOptional({
      type: String,
      nullable: true,
      example: '1250.00',
      description: 'A decimal string: up to 12 digits and 2 decimals, never a number.',
    })
    @Nullable(edit)
    @IsString()
    @Matches(COST_PATTERN, { message: '$property must be an amount such as 1250.00' })
    cost?: string | null;

    @OptionalText(edit, 100)
    invoiceNumber?: string | null;

    @OptionalText(edit, 200, 'Where the licence key is kept. Never the key itself.')
    keyReference?: string | null;

    @OptionalText(edit, 1000)
    notes?: string | null;
  }
  return LicenseFieldsDto;
}

export class CreateLicenseDto extends licenseFields(false) {}

export class UpdateLicenseDto extends licenseFields(true) {
  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class SetLicenseStatusDto {
  @ApiProperty()
  @IsBoolean()
  isClosed!: boolean;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class AssignSeatDto {
  @ApiProperty({ format: 'uuid', description: 'An active employee.' })
  @IsUUID()
  employeeId!: string;
}

export class ListLicensesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Part of the name, publisher or vendor.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: LICENSE_TYPES })
  @IsOptional()
  @IsIn(LICENSE_TYPES)
  type?: LicenseTypeCode;

  @ApiPropertyOptional({ enum: LICENSE_STATES })
  @IsOptional()
  @IsIn(LICENSE_STATES)
  state?: LicenseState;
}

export class ListSeatsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: SEAT_STATUSES, default: 'current' })
  @IsOptional()
  @IsIn(SEAT_STATUSES)
  status: (typeof SEAT_STATUSES)[number] = 'current';
}

export class LicenseResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly name: string;
  @ApiProperty({ type: String, nullable: true }) readonly publisher: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly vendor: string | null;
  @ApiProperty({ enum: LICENSE_TYPES }) readonly type: LicenseTypeCode;
  @ApiProperty() readonly totalSeats: number;
  @ApiProperty({ description: 'Seats held now.' }) readonly usedSeats: number;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly startDate: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly expiryDate: string | null;
  @ApiProperty({ type: String, nullable: true, example: '1250.00' }) readonly cost: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly invoiceNumber: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly keyReference: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly notes: string | null;
  @ApiProperty() readonly isClosed: boolean;
  @ApiProperty({ enum: LICENSE_STATES }) readonly state: LicenseState;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;

  constructor({ license, state }: LicenseView) {
    this.id = license.id;
    this.name = license.name;
    this.publisher = license.publisher;
    this.vendor = license.vendor;
    this.type = fromDbLicenseType(license.type);
    this.totalSeats = license.totalSeats;
    this.usedSeats = license.usedSeats;
    this.startDate = dateOnly(license.startDate);
    this.expiryDate = dateOnly(license.expiryDate);
    this.cost = license.cost === null ? null : license.cost.toFixed(2);
    this.invoiceNumber = license.invoiceNumber;
    this.keyReference = license.keyReference;
    this.notes = license.notes;
    this.isClosed = license.isClosed;
    this.state = state;
    this.createdAt = license.createdAt.toISOString();
    this.updatedAt = license.updatedAt.toISOString();
  }
}

export class LicenseListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [LicenseResponseDto] })
  readonly items: LicenseResponseDto[];

  constructor(request: PageRequest, page: PageResult<LicenseView>) {
    super(request, page.totalItems);
    this.items = page.items.map((view) => new LicenseResponseDto(view));
  }
}

export class SeatResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ type: EmployeeReferenceDto }) readonly employee: EmployeeReferenceDto;
  @ApiProperty({ format: 'date-time' }) readonly assignedAt: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  readonly releasedAt: string | null;

  constructor(seat: SeatRecord) {
    this.id = seat.id;
    this.employee = new EmployeeReferenceDto(seat.employee);
    this.assignedAt = seat.assignedAt.toISOString();
    this.releasedAt = seat.releasedAt === null ? null : seat.releasedAt.toISOString();
  }
}

export class SeatListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [SeatResponseDto] })
  readonly items: SeatResponseDto[];

  constructor(request: PageRequest, page: PageResult<SeatRecord>) {
    super(request, page.totalItems);
    this.items = page.items.map((seat) => new SeatResponseDto(seat));
  }
}

/** What a holder sees: no cost, invoice, key reference, notes or other holders. */
export class MyLicenseResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly name: string;
  @ApiProperty({ type: String, nullable: true }) readonly publisher: string | null;
  @ApiProperty({ enum: LICENSE_TYPES }) readonly type: LicenseTypeCode;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly expiryDate: string | null;
  @ApiProperty({ enum: LICENSE_STATES }) readonly state: LicenseState;
  @ApiProperty({ format: 'date-time' }) readonly assignedAt: string;

  constructor({ seat, state }: MyLicenseView) {
    this.id = seat.license.id;
    this.name = seat.license.name;
    this.publisher = seat.license.publisher;
    this.type = fromDbLicenseType(seat.license.type);
    this.expiryDate = dateOnly(seat.license.expiryDate);
    this.state = state;
    this.assignedAt = seat.assignedAt.toISOString();
  }
}

export class MyLicenseListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [MyLicenseResponseDto] })
  readonly items: MyLicenseResponseDto[];

  constructor(request: PageRequest, page: PageResult<MyLicenseView>) {
    super(request, page.totalItems);
    this.items = page.items.map((view) => new MyLicenseResponseDto(view));
  }
}
