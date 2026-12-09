import { beforeAll, describe, expect, it } from 'vitest';
import { runAsLab, runAsSystem, runWithContext } from '../../lib/context';
import { MedicalAidModel } from '../../modules/medicalAids/medicalAid.models';
import { createLab } from '../../test/helpers';

describe('tenant plugin', () => {
  let labA: string;
  let labB: string;
  let aidB: string;

  beforeAll(async () => {
    labA = String((await createLab())._id);
    labB = String((await createLab())._id);
    await runAsLab(labA, () => MedicalAidModel.create({ code: 'BOMAID', name: 'A-Bomaid' }));
    aidB = String(
      (await runAsLab(labB, () => MedicalAidModel.create({ code: 'BOMAID', name: 'B-Bomaid' })))
        ._id,
    );
    await runAsLab(labB, () => MedicalAidModel.create({ code: 'PULA', name: 'B-Pula' }));
  });

  it('sets labId from context on create', async () => {
    const doc = await runAsLab(labA, () =>
      MedicalAidModel.create({ code: 'PULA', name: 'A-Pula' }),
    );
    expect(String(doc.labId)).toBe(labA);
  });

  it('only returns the current lab’s documents', async () => {
    const names = await runAsLab(labB, async () =>
      (await MedicalAidModel.find().lean()).map((d) => d.name).sort(),
    );
    expect(names).toEqual(['B-Bomaid', 'B-Pula']);
  });

  it('cannot read another lab’s document by id', async () => {
    expect(await runAsLab(labA, () => MedicalAidModel.findById(aidB))).toBeNull();
    expect(await runAsLab(labA, () => MedicalAidModel.countDocuments({ _id: aidB }))).toBe(0);
  });

  it('cannot update or delete another lab’s document', async () => {
    const upd = await runAsLab(labA, () =>
      MedicalAidModel.updateOne({ _id: aidB }, { name: 'hacked' }),
    );
    expect(upd.matchedCount).toBe(0);
    const del = await runAsLab(labA, () => MedicalAidModel.deleteOne({ _id: aidB }));
    expect(del.deletedCount).toBe(0);
    // filter that tries to override labId is still forced to the context lab
    const forced = await runAsLab(labA, () => MedicalAidModel.find({ labId: labB }).lean());
    expect(forced.every((d) => String(d.labId) === labA)).toBe(true);
  });

  it('cannot create a document for another lab', async () => {
    await expect(
      runAsLab(labA, () => MedicalAidModel.create({ code: 'X', name: 'x', labId: labB })),
    ).rejects.toThrow(/another lab/);
    await expect(
      runAsLab(labA, () => MedicalAidModel.insertMany([{ code: 'Y', name: 'y', labId: labB }])),
    ).rejects.toThrow(/another lab/);
  });

  it('insertMany stamps the context lab', async () => {
    const [doc] = await runAsLab(labA, () =>
      MedicalAidModel.insertMany([{ code: 'Z', name: 'z' }]),
    );
    expect(String(doc!.labId)).toBe(labA);
  });

  it('filters aggregate pipelines', async () => {
    const rows = await runAsLab(labB, () =>
      MedicalAidModel.aggregate([{ $group: { _id: '$labId', n: { $sum: 1 } } }]),
    );
    expect(rows).toHaveLength(1);
    expect(String(rows[0]._id)).toBe(labB);
  });

  it('throws when there is no lab context', async () => {
    await expect(MedicalAidModel.find()).rejects.toThrow(/without a lab context/);
    await expect(
      runWithContext({ userId: 'x', role: 'DOCTOR' }, () => MedicalAidModel.find()),
    ).rejects.toThrow(/without a lab context/);
  });

  it('blocks bulkWrite outside system context', async () => {
    await expect(
      runAsLab(labA, () => MedicalAidModel.bulkWrite([{ deleteMany: { filter: {} } }])),
    ).rejects.toThrow(/bulkWrite/);
  });

  it('system context can see all labs', async () => {
    const count = await runAsSystem(() => MedicalAidModel.countDocuments({ code: 'BOMAID' }));
    expect(count).toBe(2);
  });
});
