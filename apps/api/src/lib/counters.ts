import { Schema, model } from 'mongoose';

const counterSchema = new Schema(
  { _id: { type: String, required: true }, seq: { type: Number, default: 0 } },
  { versionKey: false },
);
const CounterModel = model('Counter', counterSchema);

/** Atomically returns the next number for a key (1, 2, 3…). Safe under concurrency. */
export async function nextSeq(key: string): Promise<number> {
  const doc = await CounterModel.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return doc!.seq;
}

/** YYMMDD for a YYYY-MM-DD date. */
export const yymmdd = (isoDate: string) => isoDate.slice(2).replaceAll('-', '');
