import type { RegisterDoctorInput } from '@lab/shared';
import { conflict, forbidden, notFound } from '../../lib/errors';
import { sendMail } from '../../lib/mailer';
import { doctorLinkedEmail } from '../../lib/emails';
import { audit } from '../audit/audit.service';
import { sendInvite } from '../auth/auth.service';
import { LabModel } from '../labs/lab.model';
import { notify } from '../notifications/notifications.service';
import { UserModel } from '../users/user.model';
import { DoctorModel, type DoctorDoc } from './doctor.model';

const maskEmail = (e: string) =>
  e.replace(
    /^(.)(.*)(@.*)$/,
    (_m, a: string, b: string, c: string) => `${a}${'*'.repeat(Math.max(1, b.length))}${c}`,
  );

export type RegisterOutcome = 'invited' | 'linked' | 'reactivated';

/**
 * Registers a doctor for a lab. Doctors are matched by email across the platform:
 * an existing doctor is linked to this lab instead of being duplicated. A different doctor
 * with the same phone number is treated as a possible duplicate and rejected, never merged.
 */
export async function registerDoctor(
  labId: string,
  adminId: string,
  input: RegisterDoctorInput,
): Promise<{ doctor: DoctorDoc; outcome: RegisterOutcome }> {
  const lab = await LabModel.findById(labId).select('name').lean();
  if (!lab) throw notFound('Lab not found');
  const existingUser = await UserModel.findOne({ email: input.email });

  if (existingUser) {
    if (existingUser.role !== 'DOCTOR')
      throw conflict('This email belongs to a lab staff or admin account, not a doctor');
    const doctor = await DoctorModel.findOne({ userId: existingUser._id });
    if (!doctor)
      throw conflict('This email is registered but has no doctor profile. Contact support.');
    const link = doctor.labs.find((l) => String(l.labId) === labId);
    if (link?.status === 'active')
      throw conflict(`${doctor.name} is already registered with your lab`);
    let outcome: RegisterOutcome;
    if (link) {
      link.status = 'active';
      outcome = 'reactivated';
    } else {
      doctor.labs.push({
        labId,
        status: 'active',
        registeredBy: adminId,
        registeredAt: new Date(),
      });
      outcome = 'linked';
    }
    await doctor.save();
    await audit({
      action: `doctor.${outcome}`,
      entity: 'Doctor',
      entityId: doctor._id,
      meta: { email: doctor.email },
    });
    if (outcome === 'linked') {
      await notify({
        userIds: [String(existingUser._id)],
        type: 'doctor.linked',
        title: `${lab.name} added you as a referring doctor`,
        body: 'You can now send them test requests.',
        link: '/doctor',
      });
      if (existingUser.status === 'active')
        await sendMail({
          to: doctor.email,
          ...doctorLinkedEmail({ name: doctor.name, labName: lab.name }),
        });
      else await sendInvite(existingUser, lab.name);
    }
    return { doctor, outcome };
  }

  const samePhone = await DoctorModel.findOne({ phone: input.phone }).select('email name').lean();
  if (samePhone) {
    throw conflict(
      `A doctor with this phone number is already registered under ${maskEmail(samePhone.email)}. If this is the same doctor, register them with that email address.`,
    );
  }

  const user = await UserModel.create({
    name: input.name,
    email: input.email,
    phone: input.phone,
    role: 'DOCTOR',
    status: 'invited',
  });
  try {
    const doctor = await DoctorModel.create({
      userId: user._id,
      name: input.name,
      email: input.email,
      phone: input.phone,
      clinic: input.clinic,
      practiceName: input.practiceName,
      hpcbNumber: input.hpcbNumber,
      practiceNumbers: input.practiceNumbers,
      labs: [{ labId, status: 'active', registeredBy: adminId }],
    });
    await audit({
      action: 'doctor.invited',
      entity: 'Doctor',
      entityId: doctor._id,
      after: doctor,
    });
    await sendInvite(user, lab.name);
    return { doctor, outcome: 'invited' };
  } catch (err) {
    await UserModel.deleteOne({ _id: user._id });
    throw err;
  }
}

/** The doctor, if linked to this lab (any status). */
export async function findLabDoctor(labId: string, id: unknown) {
  const doctor = await DoctorModel.findOne({ _id: String(id), 'labs.labId': labId });
  if (!doctor) throw notFound('Doctor not found');
  return doctor;
}

export async function doctorForUser(userId: string) {
  const doctor = await DoctorModel.findOne({ userId });
  if (!doctor) throw forbidden('No doctor profile for this account');
  return doctor;
}

/** Throws unless the doctor is actively linked to an active lab. */
export async function assertCanOrderFrom(doctor: DoctorDoc, labId: string) {
  const link = doctor.labs.find((l) => String(l.labId) === labId);
  if (!link || link.status !== 'active') throw forbidden('You are not registered with this lab');
  const lab = await LabModel.findOne({ _id: labId, active: true }).select('name code').lean();
  if (!lab) throw forbidden('This lab is not accepting requests');
  return lab;
}
