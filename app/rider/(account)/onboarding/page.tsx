"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { RiderShell, RIDER_ROUTES } from "@/components/rider-web/Shell";
import { DocumentsCard } from "@/components/rider-web/DocumentsCard";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { Checkbox, Field, SelectInput, TextInput } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { riderFetch } from "@/lib/rider-web/api";
import { canEditApplication } from "@/lib/rider-web/copy";
import { clearDraft, loadDraft, saveDraft } from "@/lib/vendor-web/drafts";
import { INDIAN_STATES, MAX_SERVICE_PINCODES, PINCODE_RE } from "@/lib/vendor-web/validation";
import { EMPTY_FORM, STEPS, buildBody, draftable, formFromApplication, licenceRequiredForForm, problemUpTo, requiredKeysForForm, stepForField, type RiderForm, type StepId } from "@/lib/rider-web/form";
import { setRiderMe, useRiderSession } from "@/lib/rider-web/session";
import { VEHICLE_LABEL, VEHICLE_TYPES, FUEL_LABEL, GENDERS } from "@/lib/rider/application";
import type { RiderMe } from "@/lib/rider/state";

const GENDER_LABEL: Record<string, string> = { FEMALE: "Female", MALE: "Male", OTHER: "Other", PREFER_NOT_TO_SAY: "Prefer not to say" };
const DRAFT_KEY = (uid: string) => `rider-${uid}`;

type Err = { field: string; error: string } | null;

function Onboarding() {
  const router = useRouter();
  const s = useRiderSession();
  const me = s.me!;
  const uid = s.user?.uid ?? "";
  const [form, setForm] = useState<RiderForm>(EMPTY_FORM);
  const [ready, setReady] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [err, setErr] = useState<Err>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const step: StepId = STEPS[stepIndex].id;

  useEffect(() => {
    if (ready) return;
    if (me.application) setForm(formFromApplication(me.application));
    else setForm({ ...EMPTY_FORM, ...(uid ? (loadDraft<Partial<RiderForm>>(DRAFT_KEY(uid)) ?? {}) : {}) });
    setReady(true);
  }, [me, uid, ready]);
  useEffect(() => {
    if (ready && uid) saveDraft(DRAFT_KEY(uid), draftable(form));
  }, [form, ready, uid]);
  useEffect(() => {
    if (!canEditApplication(me.state)) router.replace(RIDER_ROUTES.status);
  }, [me.state, router]);

  const set = (patch: Partial<RiderForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setServerError(null);
  };
  const e = (field: string) => (err && err.field === field ? err.error : null);
  const digits = (v: string, n: number) => v.replace(/\D/g, "").slice(0, n);
  const licence = licenceRequiredForForm(form);
  const keys = requiredKeysForForm(form);
  const missing = keys.filter((k) => !me.documents.some((d) => d.key === k));

  function next() {
    const p = problemUpTo(step, form);
    setErr(p);
    if (p) {
      const i = STEPS.findIndex((x) => x.id === p.step);
      if (i < stepIndex) setStepIndex(i);
      return;
    }
    if (step === "documents" && missing.length > 0) return setErr({ field: "documents", error: `Upload these documents to continue: ${missing.map((k) => k.replace(/_/g, " ")).join(", ")}.` });
    setStepIndex((i) => Math.min(i + 1, STEPS.length - 1));
  }

  function addPincode() {
    const p = extra.trim();
    if (!PINCODE_RE.test(p)) return setErr({ field: "servicePincodes", error: "Enter a valid 6-digit pincode." });
    if (p === form.pincode || form.extraPincodes.includes(p)) return setErr({ field: "servicePincodes", error: "That pincode is already on the list." });
    if (form.extraPincodes.length + 1 >= MAX_SERVICE_PINCODES) return setErr({ field: "servicePincodes", error: `Up to ${MAX_SERVICE_PINCODES} pincodes, including your home pincode.` });
    setErr(null);
    set({ extraPincodes: [...form.extraPincodes, p] });
    setExtra("");
  }

  async function submit() {
    if (busy) return;
    const p = problemUpTo("review", form);
    if (p) {
      setErr(p);
      return setStepIndex(STEPS.findIndex((x) => x.id === p.step));
    }
    setBusy(true);
    setServerError(null);
    try {
      const res = await riderFetch<{ rider: RiderMe }>("/application", buildBody(form));
      setRiderMe(res.rider);
      if (uid) clearDraft(DRAFT_KEY(uid));
      router.replace(RIDER_ROUTES.status);
    } catch (error) {
      setServerError((error as Error).message);
      setBusy(false);
    }
  }

  function onSubmit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (step === "review") void submit();
    else next();
  }

  const t = (id: string, label: string, props: { value: string; onChange: (v: string) => void; hint?: string; optional?: boolean; inputMode?: "numeric" | "tel" | "text"; max?: number; auto?: string; type?: string; upper?: boolean; field?: string }) => (
    <Field id={id} label={label} optional={props.optional} hint={props.hint} error={e(props.field ?? id)}>
      <TextInput id={id} type={props.type} inputMode={props.inputMode} maxLength={props.max} autoComplete={props.auto} value={props.value} onChange={(ev) => props.onChange(props.upper ? ev.target.value.toUpperCase() : ev.target.value)} invalid={!!e(props.field ?? id)} error={e(props.field ?? id)} hint={props.hint} />
    </Field>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] sm:text-[30px]">{me.application ? "Edit your application" : "Become a GlowVai rider"}</h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#4F5B76]">Seven short steps. Your progress is saved on this device until you send it.</p>
      </header>
      {!ready ? null : (
        <form onSubmit={onSubmit} noValidate className="space-y-6">
          <div className="vw-card rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white px-4 py-4 sm:px-6">
            <div className="flex items-center justify-between text-[13px] font-semibold text-[#4F5B76]">
              <span>Step {stepIndex + 1} of {STEPS.length}</span>
              <span className="text-[#0057FB]">{STEPS[stepIndex].label}</span>
            </div>
            <div role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={stepIndex + 1} aria-label="Application progress" className="mt-3 h-2 overflow-hidden rounded-full bg-[#E3EAF8]">
              <div className="vw-ring-arc h-full rounded-full bg-[#0057FB]" style={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }} />
            </div>
          </div>

          {serverError ? <Notice>{serverError}</Notice> : null}

          {step === "account" ? (
            <Card title="1. Your account" description="How we reach you and where you want to deliver.">
              <div className="space-y-5">
                <Field id="accountEmail" label="Email" hint="The email you signed up with.">
                  <TextInput id="accountEmail" value={s.account?.email ?? ""} readOnly disabled className="bg-[#F6F7F9]" hint="The email you signed up with." />
                </Field>
                {t("mobile", "Mobile number", { value: form.mobile, onChange: (v) => set({ mobile: digits(v, 12) }), inputMode: "numeric", auto: "tel-national", hint: "10-digit Indian mobile number.", field: "contactNumber" })}
                {t("city", "City or area", { value: form.city, onChange: (v) => set({ city: v }), auto: "address-level2" })}
                {t("pincode", "Home pincode", { value: form.pincode, onChange: (v) => set({ pincode: digits(v, 6) }), inputMode: "numeric", auto: "postal-code" })}
                <div>
                  <p className="text-[14px] font-semibold">Pincodes you want to deliver in</p>
                  <p className="mt-1 text-[13px] text-[#4F5B76]">Your home pincode is always included. Add up to {MAX_SERVICE_PINCODES - 1} more.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {PINCODE_RE.test(form.pincode) ? <span className="inline-flex min-h-[36px] items-center rounded-full bg-[#EAF2FF] px-3 text-[13px] font-semibold text-[#0B3B8F]">{form.pincode} (home)</span> : null}
                    {form.extraPincodes.map((p) => (
                      <span key={p} className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-black/15 bg-white pl-3 text-[13px] font-semibold">
                        {p}
                        <button type="button" aria-label={`Remove ${p}`} onClick={() => set({ extraPincodes: form.extraPincodes.filter((x) => x !== p) })} className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-[#4F5B76]">×</button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-3 flex items-start gap-2">
                    <div className="flex-1">
                      <Field id="extraPincode" label="Add a pincode" error={e("servicePincodes")}>
                        <TextInput id="extraPincode" inputMode="numeric" maxLength={6} value={extra} onChange={(ev) => setExtra(digits(ev.target.value, 6))} invalid={!!e("servicePincodes")} error={e("servicePincodes")} />
                      </Field>
                    </div>
                    <div className="pt-7"><Button variant="secondary" onClick={addPincode}>Add</Button></div>
                  </div>
                </div>
                {t("referral", "Referral code", { value: form.referralCode, onChange: (v) => set({ referralCode: v.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12) }), optional: true, field: "referralCode", hint: "If another rider invited you." })}
              </div>
            </Card>
          ) : null}

          {step === "personal" ? (
            <Card title="2. About you" description="Exactly as on your Aadhaar card.">
              <div className="space-y-5">
                {t("fullName", "Full name", { value: form.fullName, onChange: (v) => set({ fullName: v }), auto: "name" })}
                {t("dob", "Date of birth", { value: form.dateOfBirth, onChange: (v) => set({ dateOfBirth: v }), type: "date", field: "dateOfBirth", hint: "You must be 18 or older." })}
                <Field id="gender" label="Gender" optional error={e("gender")}>
                  <SelectInput id="gender" value={form.gender} onChange={(ev) => set({ gender: ev.target.value })}>
                    <option value="">Prefer not to choose</option>
                    {GENDERS.map((g) => <option key={g} value={g}>{GENDER_LABEL[g]}</option>)}
                  </SelectInput>
                </Field>
                {t("street", "Home address", { value: form.streetAddress, onChange: (v) => set({ streetAddress: v }), auto: "street-address", field: "streetAddress" })}
                <Field id="state" label="State or union territory" error={e("state")}>
                  <SelectInput id="state" value={form.state} onChange={(ev) => set({ state: ev.target.value })} invalid={!!e("state")} error={e("state")}>
                    <option value="">Choose a state</option>
                    {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </SelectInput>
                </Field>
                <div className="space-y-5 border-t border-[#0B1B3F]/[0.09] pt-5">
                  <p className="text-[14px] font-semibold">Emergency contact</p>
                  {t("ecName", "Contact name", { value: form.ecName, onChange: (v) => set({ ecName: v }), field: "emergencyContact.name" })}
                  {t("ecMobile", "Contact mobile", { value: form.ecMobile, onChange: (v) => set({ ecMobile: digits(v, 12) }), inputMode: "numeric", field: "emergencyContact.contactNumber", hint: "A different number from yours." })}
                </div>
                <p className="text-[13px] text-[#4F5B76]">You add your profile selfie with your documents in step 4.</p>
              </div>
            </Card>
          ) : null}

          {step === "vehicle" ? (
            <Card title="3. Your vehicle" description="A bicycle needs no licence, RC or insurance.">
              <div className="space-y-5">
                <Field id="vehicleType" label="Vehicle type" error={e("vehicleType")}>
                  <SelectInput id="vehicleType" value={form.vehicleType} onChange={(ev) => set({ vehicleType: ev.target.value })} invalid={!!e("vehicleType")} error={e("vehicleType")}>
                    <option value="">Choose a vehicle</option>
                    {VEHICLE_TYPES.map((v) => <option key={v} value={v}>{VEHICLE_LABEL[v]}</option>)}
                  </SelectInput>
                </Field>
                {form.vehicleType === "EV" ? <Checkbox id="evNeedsLicence" label="My EV needs a driving licence and registration (not a low-speed model)" checked={form.evNeedsLicence} onChange={(v) => set({ evNeedsLicence: v })} /> : null}
                {form.vehicleType && form.vehicleType !== "BICYCLE" ? (
                  <>
                    {t("make", "Make", { value: form.vehicleMake, onChange: (v) => set({ vehicleMake: v }), field: "vehicleMake", hint: "For example Honda." })}
                    {t("model", "Model", { value: form.vehicleModel, onChange: (v) => set({ vehicleModel: v }), field: "vehicleModel", hint: "For example Activa." })}
                    {form.vehicleType !== "EV" ? (
                      <Field id="fuel" label="Fuel" error={e("fuelType")}>
                        <SelectInput id="fuel" value={form.fuelType} onChange={(ev) => set({ fuelType: ev.target.value })}>
                          {(["PETROL", "CNG"] as const).map((f) => <option key={f} value={f}>{FUEL_LABEL[f]}</option>)}
                        </SelectInput>
                      </Field>
                    ) : null}
                    {licence ? t("plate", "Registration number", { value: form.vehicleNumber, onChange: (v) => set({ vehicleNumber: v }), upper: true, field: "vehicleNumber", hint: "For example KA01AB1234." }) : null}
                  </>
                ) : null}
                <p className="text-[13px] text-[#4F5B76]">You add a photo of the vehicle with your documents in the next step.</p>
              </div>
            </Card>
          ) : null}

          {step === "documents" ? (
            <div className="space-y-6">
              <Card title="4. Your documents" description="We keep only the last 4 digits of your Aadhaar and PAN. The photos are private and only our verification team can open them.">
                <div className="space-y-5">
                  {t("aadhaar", "Last 4 digits of your Aadhaar", { value: form.aadhaarLast4, onChange: (v) => set({ aadhaarLast4: digits(v, 4) }), inputMode: "numeric", max: 4, field: "aadhaarLast4", hint: "Never type the full number." })}
                  {t("pan", "PAN", { value: form.pan, onChange: (v) => set({ pan: v }), upper: true, max: 12, field: "pan", hint: "Checked for format; we keep only the last 4 characters. Re-enter it when you edit." })}
                  {licence ? (
                    <>
                      {t("licenceNumber", "Driving licence number", { value: form.licenceNumber, onChange: (v) => set({ licenceNumber: v }), upper: true, max: 30, field: "licenceNumber" })}
                      {t("licenceExpiry", "Licence expiry date", { value: form.licenceExpiry, onChange: (v) => set({ licenceExpiry: v }), type: "date", field: "licenceExpiry" })}
                      {t("insuranceExpiry", "Vehicle insurance expiry date", { value: form.insuranceExpiry, onChange: (v) => set({ insuranceExpiry: v }), type: "date", field: "insuranceExpiry" })}
                    </>
                  ) : null}
                  <div>
                    <Checkbox id="bg" label="I agree to a police verification and background check" checked={form.backgroundCheckConsent} onChange={(v) => set({ backgroundCheckConsent: v })} />
                    {e("backgroundCheckConsent") ? <p className="text-[13px] text-[#B42318]">{e("backgroundCheckConsent")}</p> : null}
                  </div>
                </div>
              </Card>
              <DocumentsCard keys={[...keys, "id_selfie"]} reviews={me.documentReviews} onChanged={() => void s.refresh()} />
              {e("documents") ? <Notice>{e("documents")}</Notice> : null}
            </div>
          ) : null}

          {step === "payout" ? (
            <Card title="5. Where we pay you" description="Add a bank account, a UPI ID, or both. We store only the last 4 digits of the account number; the full number is never sent to us here.">
              <div className="space-y-5">
                {t("bankHolder", "Account holder's name", { value: form.bankHolder, onChange: (v) => set({ bankHolder: v }), optional: true, field: "payout.bank.holderName" })}
                {t("bankName", "Bank name", { value: form.bankName, onChange: (v) => set({ bankName: v }), optional: true, field: "payout.bank.bankName" })}
                {t("ifsc", "IFSC", { value: form.ifsc, onChange: (v) => set({ ifsc: v }), upper: true, max: 15, optional: true, field: "payout.bank.ifsc", hint: "11 characters, for example HDFC0001234. Re-enter it when you edit." })}
                {t("accLast4", "Last 4 digits of the account number", { value: form.accLast4, onChange: (v) => set({ accLast4: digits(v, 4) }), inputMode: "numeric", max: 4, optional: true, field: "payout.bank.accLast4" })}
                {t("upi", "UPI ID", { value: form.upiVpa, onChange: (v) => set({ upiVpa: v }), optional: true, field: "payout.upiVpa", hint: "For example name@okhdfc." })}
                {e("payout") ? <p className="text-[13px] text-[#B42318]">{e("payout")}</p> : null}
              </div>
            </Card>
          ) : null}

          {step === "agreements" ? (
            <Card title="6. Agreements" description="We save the time you accept these.">
              <div className="space-y-2">
                <Checkbox id="terms" label="I accept the GlowVai rider terms" checked={form.terms} onChange={(v) => set({ terms: v })} />
                <Checkbox id="earnings" label="I accept the payment and earnings terms" checked={form.earnings} onChange={(v) => set({ earnings: v })} />
                <Checkbox id="data" label="I agree to GlowVai processing my data to verify and pay me" checked={form.dataProcessing} onChange={(v) => set({ dataProcessing: v })} />
                {err && stepForField(err.field) === "agreements" ? <p className="text-[13px] text-[#B42318]">{err.error}</p> : null}
              </div>
            </Card>
          ) : null}

          {step === "review" ? (
            <Card title="7. Review and send" description="Check the details. Edit any step to change them.">
              <dl className="divide-y divide-black/10 text-[15px]">
                <Row label="Name" value={`${form.fullName} · born ${form.dateOfBirth}`} onEdit={() => setStepIndex(1)} />
                <Row label="Mobile" value={form.mobile ? `+91 ${form.mobile}` : "Not added"} onEdit={() => setStepIndex(0)} />
                <Row label="Address" value={[form.streetAddress, form.city, form.state, form.pincode].filter(Boolean).join(", ")} onEdit={() => setStepIndex(1)} />
                <Row label="Delivers in" value={[form.pincode, ...form.extraPincodes].filter(Boolean).join(", ")} onEdit={() => setStepIndex(0)} />
                <Row label="Emergency" value={`${form.ecName} · +91 ${form.ecMobile}`} onEdit={() => setStepIndex(1)} />
                <Row label="Vehicle" value={[VEHICLE_LABEL[form.vehicleType as keyof typeof VEHICLE_LABEL], form.vehicleMake, form.vehicleModel, form.vehicleNumber].filter(Boolean).join(" · ")} onEdit={() => setStepIndex(2)} />
                <Row label="Aadhaar" value={`Ending ${form.aadhaarLast4}`} onEdit={() => setStepIndex(3)} />
                <Row label="PAN" value={form.pan ? `Ending ${form.pan.slice(-4)}` : "Not entered"} onEdit={() => setStepIndex(3)} />
                {licence ? <Row label="Licence" value={`${form.licenceNumber} · expires ${form.licenceExpiry}`} onEdit={() => setStepIndex(3)} /> : null}
                {licence ? <Row label="Insurance" value={`Expires ${form.insuranceExpiry}`} onEdit={() => setStepIndex(3)} /> : null}
                <Row label="Documents" value={`${me.documents.length} uploaded`} onEdit={() => setStepIndex(3)} />
                <Row label="Payout" value={[form.bankName && `${form.bankName}${form.accLast4 ? ` ending ${form.accLast4}` : ""}`, form.upiVpa].filter(Boolean).join(" · ")} onEdit={() => setStepIndex(4)} />
                <Row label="Agreements" value="Terms, earnings and data consent accepted" onEdit={() => setStepIndex(5)} />
              </dl>
              <div className="mt-5"><Notice tone="info" title="What happens next">Our team reviews your details and documents. You will see the decision on your status page.</Notice></div>
            </Card>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            {stepIndex > 0 ? (
              <Button variant="secondary" onClick={() => { setErr(null); setStepIndex((i) => Math.max(0, i - 1)); }} disabled={busy}>Back</Button>
            ) : me.application ? (
              <Link href={RIDER_ROUTES.status} className="inline-flex min-h-[48px] items-center px-2 text-[14px] font-semibold text-[#0057FB]">Cancel</Link>
            ) : <span />}
            {step === "review" ? <Button type="submit" loading={busy}>Send application</Button> : <Button type="submit">Next</Button>}
          </div>
          {step === "review" ? <p className="text-[13px] text-[#4F5B76]">Once sent, the application is locked while our team reviews it.</p> : null}
        </form>
      )}
    </div>
  );
}

function Row({ label, value, onEdit }: { label: string; value: ReactNode; onEdit: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="w-24 shrink-0 text-[#4F5B76]">{label}</dt>
      <dd className="min-w-0 flex-1 break-words font-medium">{value}</dd>
      <button type="button" onClick={onEdit} className="min-h-[48px] shrink-0 px-2 text-[14px] font-semibold text-[#0057FB]">Edit</button>
    </div>
  );
}

export default function RiderOnboardingPage() {
  return (
    <RiderShell>
      <Onboarding />
    </RiderShell>
  );
}
