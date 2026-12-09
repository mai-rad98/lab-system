import { DepartmentModel } from '../departments/department.model';
import { MedicalAidModel } from '../medicalAids/medicalAid.models';
import { TestModel } from '../tests/test.model';

/** What can be ordered at the current lab (used by the doctor form and lab capture). */
export async function labCatalogue() {
  const [departments, tests, medicalAids] = await Promise.all([
    DepartmentModel.find({ active: true }).sort({ priority: 1 }).select('name code').lean(),
    TestModel.find({ active: true })
      .sort({ name: 1 })
      .select('name code departmentId sampleType container minVolumeMl turnaroundHours description')
      .lean(),
    MedicalAidModel.find({ active: true })
      .sort({ code: 1 })
      .select('code name requiresMemberNo requiresIcd10')
      .lean(),
  ]);
  return { departments, tests, medicalAids };
}
