import { Schema, model, type InferSchemaType } from 'mongoose';

/** Global ICD-10 code list (shared by all labs). */
const icd10Schema = new Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  description: { type: String, required: true },
  isBillable: { type: Boolean, default: true },
});

/** Global lab tariff codes. Codes are strings: most are numeric but some look like "S4614". */
const tariffSchema = new Schema({
  code: { type: String, required: true, unique: true, trim: true },
  description: { type: String, required: true },
  basePrice: { type: Number, required: true, min: 0 },
});

export type Icd10Code = InferSchemaType<typeof icd10Schema>;
export type TariffCode = InferSchemaType<typeof tariffSchema>;
export const Icd10CodeModel = model('Icd10Code', icd10Schema);
export const TariffCodeModel = model('TariffCode', tariffSchema);
