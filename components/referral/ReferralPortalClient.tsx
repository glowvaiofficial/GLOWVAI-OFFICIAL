"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { Badge } from "@/components/ui/Badge";
import { Accent } from "@/components/ui/Accent";
import { Button } from "@/components/ui/Button";
import { ReferralLanding } from "./ReferralLanding";
import { Section, focusRing } from "@/components/home/shared";
import { BRAND_NAME, siteConfig } from "@/config/site";
import { SITE_URL } from "@/lib/site-url";
import { Gift, Share2, QrCode, ScanLine, CheckCircle2, Copy, Check, TrendingUp, Award, Clock, ArrowRight, ShieldCheck, UserCheck, Car, GraduationCap, Upload, ChevronRight, RotateCcw, MessageSquare, DollarSign, AlertCircle } from "lucide-react";

const APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxMKXA3nFFIlX4mmbTjrOMwSa1Vu7JSgx6HIlKqmT6jLcZ0qz5ppqWFcLczaIR1RxkAuw/exec";

type ActiveView = "WELCOME" | "DRIVER_WIZARD" | "STUDENT_WIZARD" | "DASHBOARD" | "LOGIN";
type PartnerCategory = "DRIVER" | "STUDENT";

interface MetricsState {
  count: number;
  earned: number;
  declined: number;
}

export function ReferralPortalClient() {
  const [view, setView] = useState<ActiveView>("WELCOME");
  const [category, setCategory] = useState<PartnerCategory>("DRIVER");

  // Partner State
  const [partnerId, setPartnerId] = useState<string>("");
  const [partnerName, setPartnerName] = useState<string>("");
  const [partnerMeta, setPartnerMeta] = useState<string>("");
  const [loginPartnerId, setLoginPartnerId] = useState("");
  const [loginPhone, setLoginPhone] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [metrics, setMetrics] = useState<MetricsState>({ count: 0, earned: 0, declined: 0 });

  // Wizard Steps
  const [driverStep, setDriverStep] = useState<number>(1);
  const [studentStep, setStudentStep] = useState<number>(1);

  // Form Fields - Driver
  const [dName, setDName] = useState("");
  const [dPhone, setDPhone] = useState("");
  const [dVehicle, setDVehicle] = useState("");
  const [dHub, setDHub] = useState("Benz Circle");
  const [dUpi, setDUpi] = useState("");
  const [dSelfieFile, setDSelfieFile] = useState<File | null>(null);
  const [dLicenseFile, setDLicenseFile] = useState<File | null>(null);
  const [dSelfiePreview, setDSelfiePreview] = useState<string>("");
  const [dLicensePreview, setDLicensePreview] = useState<string>("");

  // Form Fields - Student
  const [sName, setSName] = useState("");
  const [sAge, setSAge] = useState("");
  const [sCollege, setSCollege] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sPhone, setSPhone] = useState("");
  const [sUpi, setSUpi] = useState("");
  const [sIdFile, setSIdFile] = useState<File | null>(null);
  const [sIdPreview, setSIdPreview] = useState<string>("");

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [statsState, setStatsState] = useState<"loading" | "ok" | "error">("loading");
  const [qrFailed, setQrFailed] = useState(false);
  const shownView = useRef<ActiveView>("WELCOME");

  // Canvas QR Ref
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // A new screen starts at its top: the register buttons at the foot of the overview would otherwise leave the visitor far down.
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    window.scrollTo(0, 0);
  }, [view]);

  // Restore existing partner session on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const queryPid =
      urlParams.get("partnerId") ||
      urlParams.get("ref") ||
      urlParams.get("driverId") ||
      urlParams.get("studentId");
    const savedPid = queryPid || localStorage.getItem("v_partner_id") || "";
    const savedCategory = (localStorage.getItem("v_partner_category") as PartnerCategory) || "DRIVER";
    const savedName = localStorage.getItem("v_partner_name") || "";
    const savedMeta = localStorage.getItem("v_partner_meta") || "";

    if (savedPid) {
      setPartnerId(savedPid);
      setCategory(savedCategory);
      setPartnerName(savedName || (savedCategory === "STUDENT" ? "Campus Ambassador" : "Auto Captain"));
      setPartnerMeta(savedMeta || (savedCategory === "STUDENT" ? "Student Ambassador" : "Auto Partner"));
      setView("DASHBOARD");

      try {
        const cached = localStorage.getItem("v_partner_metrics_" + savedPid);
        if (cached) {
          const parsed = JSON.parse(cached);
          setMetrics(parsed);
        }
      } catch {}
    }
  }, []);

  // Poll live metrics periodically when on dashboard
  useEffect(() => {
    if (view !== "DASHBOARD" || !partnerId) return;
    setStatsState("loading");

    const fetchLiveMetrics = async () => {
      try {
        const res = await fetch(
          `${APPS_SCRIPT_URL}?action=GET_PARTNER_STATS&partnerId=${encodeURIComponent(
            partnerId
          )}&t=${Date.now()}`
        );
        const data = await res.json();
        if (data && data.metrics) {
          const count =
            data.metrics.verifiedReferrals !== undefined
              ? data.metrics.verifiedReferrals
              : data.metrics.totalReferrals || 0;
          const earned =
            data.metrics.accruedBalance !== undefined
              ? data.metrics.accruedBalance
              : count * 10;
          const declined = data.metrics.declinedReferrals || 0;
          const updated = { count, earned, declined };
          setMetrics(updated);
          setStatsState("ok");
          localStorage.setItem("v_partner_metrics_" + partnerId, JSON.stringify(updated));
        } else {
          setStatsState("error");
        }
      } catch {
        setStatsState("error");
      }
    };

    fetchLiveMetrics();
    const interval = setInterval(fetchLiveMetrics, 5000);
    return () => clearInterval(interval);
  }, [view, partnerId]);

  // Generate REAL Scannable QR Code on canvas when dashboard opens
  useEffect(() => {
    if (view !== "DASHBOARD" || !partnerId || !qrCanvasRef.current) return;
    const canvas = qrCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const refUrl = `${SITE_URL}/?ref=${encodeURIComponent(partnerId)}`;
    const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
      refUrl
    )}&color=0050ff&format=png`;

    const width = 240;
    const height = 240;
    canvas.width = width;
    canvas.height = height;

    // Fill white background initial
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);

    // Load real scannable QR Code image onto canvas
    setQrFailed(false);
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.src = qrApiUrl;
    img.onload = () => {
      ctx.drawImage(img, 0, 0, width, height);
    };
    img.onerror = () => setQrFailed(true);
  }, [view, partnerId]);

  const daysLeftInMonth = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 86400000));
  };

  const handlePhotoSelect = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (f: File | null) => void,
    previewSetter: (s: string) => void
  ) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      setter(file);
      const url = URL.createObjectURL(file);
      previewSetter(url);
    }
  };

  const submitDriverForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!dName.trim() || !dPhone.trim() || !dVehicle.trim() || !dUpi.trim()) {
      setFormError("Please fill out all required fields.");
      return;
    }
    if (!dSelfieFile || !dLicenseFile) {
      setFormError("Please upload both selfie and driving license photos.");
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch(APPS_SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "REGISTER_DRIVER",
          fullName: dName.trim(),
          phone: dPhone.trim(),
          vehicleNumber: dVehicle.trim().toUpperCase(),
          hub: dHub,
          upiId: dUpi.trim(),
          selfieUrl: dSelfiePreview || "PHOTO_ATTACHED",
          idDocUrl: dLicensePreview || "PHOTO_ATTACHED",
        }),
      });
      const data = await resp.json();
      const generatedId = data.driverId || data.partnerId;
      if (!generatedId) throw new Error("No partner ID returned");

      setPartnerId(generatedId);
      setPartnerName(dName.trim());
      setPartnerMeta(`${dVehicle.trim().toUpperCase()} • ${dHub}`);
      setCategory("DRIVER");

      localStorage.setItem("v_partner_id", generatedId);
      localStorage.setItem("v_partner_name", dName.trim());
      localStorage.setItem("v_partner_meta", `${dVehicle.trim().toUpperCase()} • ${dHub}`);
      localStorage.setItem("v_partner_category", "DRIVER");

      setView("DASHBOARD");
    } catch {
      setFormError("We could not confirm your registration. Check your connection and try again, or contact us if it keeps happening.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitStudentForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!sName.trim() || !sAge.trim() || !sCollege.trim() || !sEmail.trim() || !sPhone.trim() || !sUpi.trim()) {
      setFormError("Please fill out all required fields.");
      return;
    }
    if (!sIdFile) {
      setFormError("Please upload your college student ID card.");
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch(APPS_SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          action: "REGISTER_STUDENT",
          fullName: sName.trim(),
          age: sAge.trim(),
          collegeName: sCollege.trim(),
          gmailId: sEmail.trim(),
          phone: sPhone.trim(),
          upiId: sUpi.trim(),
          idDocUrl: sIdPreview || "PHOTO_ATTACHED",
        }),
      });
      const data = await resp.json();
      const generatedId = data.studentId || data.partnerId;
      if (!generatedId) throw new Error("No partner ID returned");

      setPartnerId(generatedId);
      setPartnerName(sName.trim());
      setPartnerMeta(`${sCollege.trim()} • Ambassador`);
      setCategory("STUDENT");

      localStorage.setItem("v_partner_id", generatedId);
      localStorage.setItem("v_partner_name", sName.trim());
      localStorage.setItem("v_partner_meta", `${sCollege.trim()} • Ambassador`);
      localStorage.setItem("v_partner_category", "STUDENT");

      setView("DASHBOARD");
    } catch {
      setFormError("We could not confirm your registration. Check your connection and try again, or contact us if it keeps happening.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyLink = () => {
    const link = `${SITE_URL}/?ref=${encodeURIComponent(partnerId)}`;
    setCopyFailed(false);
    if (!navigator.clipboard) {
      setCopyFailed(true);
      return;
    }
    navigator.clipboard.writeText(link).then(
      () => {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      },
      () => setCopyFailed(true)
    );
  };

  const shareWhatsApp = () => {
    const link = `${SITE_URL}/?ref=${encodeURIComponent(partnerId)}`;
    const text = encodeURIComponent(
      `Join GLOW VAI skincare! Use my partner code: ${partnerId}\n${link}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    try {
      const res = await fetch(
        `${APPS_SCRIPT_URL}?action=LOGIN_PARTNER&partnerId=${encodeURIComponent(loginPartnerId.trim())}&phone=${encodeURIComponent(loginPhone.trim())}&t=${Date.now()}`
      );
      const data = await res.json();
      if (data && data.status === "SUCCESS" && data.partner) {
        const p = data.partner;
        const isStudent = p.partnerType === "STUDENT";
        const name = p.fullName || (isStudent ? "Campus Ambassador" : "Auto Captain");
        const meta = isStudent ? "Student Ambassador" : "Auto Partner";
        setPartnerId(p.partnerId);
        setCategory(isStudent ? "STUDENT" : "DRIVER");
        setPartnerName(name);
        setPartnerMeta(meta);
        localStorage.setItem("v_partner_id", p.partnerId);
        localStorage.setItem("v_partner_name", name);
        localStorage.setItem("v_partner_meta", meta);
        localStorage.setItem("v_partner_category", isStudent ? "STUDENT" : "DRIVER");
        setLoginPhone("");
        setView("DASHBOARD");
      } else if (data && data.status === "RATE_LIMITED") {
        setLoginError("Too many attempts. Please wait a minute and try again.");
      } else {
        setLoginError("Partner ID or phone number not found. Check both and try again.");
      }
    } catch {
      setLoginError("Could not reach the server. Please try again.");
    } finally {
      setLoginBusy(false);
    }
  };

  const resetRegistration = () => {
    localStorage.removeItem("v_partner_id");
    localStorage.removeItem("v_partner_name");
    localStorage.removeItem("v_partner_meta");
    setPartnerId("");
    setPartnerName("");
    setPartnerMeta("");
    setView("WELCOME");
  };

  if (view === "WELCOME") {
    return (
      <ReferralLanding
        onDriver={() => {
          setCategory("DRIVER");
          setDriverStep(1);
          setFormError("");
          setView("DRIVER_WIZARD");
        }}
        onStudent={() => {
          setCategory("STUDENT");
          setStudentStep(1);
          setFormError("");
          setView("STUDENT_WIZARD");
        }}
        onLogin={() => {
          setLoginError("");
          setView("LOGIN");
        }}
      />
    );
  }

  return (
    <div className="bg-paper text-ink">
      <Section pad="md" labelledBy="ref-portal-title" className="gv-wash">
        <div className="max-w-2xl mx-auto mb-10">
          <button type="button" onClick={() => setView("WELCOME")} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4 rounded focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand">
            Back to the referral overview
          </button>
          <h1 id="ref-portal-title" className="mt-4 font-display font-bold text-[clamp(2.25rem,1.5rem+3.6vw,4.25rem)] leading-[1.04] tracking-[-0.035em]">
            Partner <span className="text-brand">referral</span> network
          </h1>
        </div>

        {/* ----------------- SCREEN 2: AUTO DRIVER WIZARD ----------------- */}
        {view === "LOGIN" && (
          <div className="max-w-md mx-auto gv-pg-card p-6 sm:p-8 space-y-5">
            <div className="space-y-1 text-center">
              <h2 className="font-display font-bold text-xl text-ink">Partner Log In</h2>
              <p className="text-sm text-ink-muted">
                Enter the Partner ID from your registration and the phone number you registered with.
              </p>
            </div>
            <form onSubmit={handleLogin} className="space-y-4 text-sm">
              <div className="space-y-1">
                <label htmlFor="ref-login-id" className="font-bold text-ink-muted block">Partner ID</label>
                <input
                  id="ref-login-id"
                  type="text"
                  required
                  value={loginPartnerId}
                  onChange={(e) => setLoginPartnerId(e.target.value)}
                  placeholder="e.g. GLV-AUTO-001-ABCD"
                  className="gv-field font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ref-login-phone" className="font-bold text-ink-muted block">Registered Phone Number</label>
                <input
                  id="ref-login-phone"
                  type="tel"
                  required
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="gv-field font-semibold"
                />
              </div>
              {loginError && (
                <div role="alert" className="bg-paper-deep text-ink p-3 rounded-2xl border border-ink/20 font-semibold">{loginError}</div>
              )}
              <button
                type="submit"
                disabled={loginBusy}
                className={`w-full min-h-[52px] px-4 rounded-full bg-brand hover:bg-brand-dark text-white font-semibold text-[1.0625rem] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${focusRing}`}
              >
                <span>{loginBusy ? "Checking..." : "Log In"}</span>
              </button>
            </form>
            <div className="text-center">
              <button
                type="button"
                onClick={() => { setLoginError(""); setView("WELCOME"); }}
                className={`inline-flex min-h-11 items-center rounded text-sm font-semibold text-ink-muted hover:text-brand cursor-pointer ${focusRing}`}
              >
                New partner? Register instead
              </button>
            </div>
          </div>
        )}

        {view === "DRIVER_WIZARD" && (
          <div className="gv-pg-card p-6 sm:p-10 max-w-lg mx-auto space-y-6">
            <div className="flex items-center justify-between border-b border-ink/10 pb-4">
              <div>
                <span className="text-xs font-bold text-brand uppercase tracking-[0.1em] block">
                  Step {driverStep} of 3
                </span>
                <h2 className="font-display font-bold text-xl text-ink">Auto Driver Registration</h2>
              </div>
              <button
                onClick={() => setView("WELCOME")}
                className={`inline-flex min-h-11 min-w-11 items-center justify-end rounded text-sm text-ink-muted hover:text-ink font-semibold ${focusRing}`}
              >
                Cancel
              </button>
            </div>

            {formError && (
              <div role="alert" className="bg-coral/10 border border-ink/20 p-3.5 rounded-2xl text-ink text-sm font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={submitDriverForm} className="space-y-4">
              {driverStep === 1 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="ref-d-name" className="block text-sm font-bold text-ink">Driver Full Name *</label>
                    <input
                      id="ref-d-name"
                      type="text"
                      required
                      placeholder="e.g. Rajesh Kumar"
                      value={dName}
                      onChange={(e) => setDName(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="ref-d-phone" className="block text-sm font-bold text-ink">Mobile Phone Number *</label>
                    <input
                      id="ref-d-phone"
                      type="tel"
                      required
                      maxLength={10}
                      placeholder="10-digit mobile number"
                      value={dPhone}
                      onChange={(e) => setDPhone(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    className="w-full"
                    onClick={() => {
                      if (!dName.trim() || !dPhone.trim()) {
                        setFormError("Please enter your name and phone number.");
                        return;
                      }
                      setFormError("");
                      setDriverStep(2);
                    }}
                  >
                    Continue to Step 2 &rarr;
                  </Button>
                </div>
              )}

              {driverStep === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="ref-d-vehicle" className="block text-sm font-bold text-ink">Vehicle Registration Number *</label>
                    <input
                      id="ref-d-vehicle"
                      type="text"
                      required
                      placeholder="AP 16 XX 1234"
                      value={dVehicle}
                      onChange={(e) => setDVehicle(e.target.value.toUpperCase())}
                      className="gv-field uppercase"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="ref-d-hub" className="block text-sm font-bold text-ink">Primary Hub / Stand Location *</label>
                    <select id="ref-d-hub"
                      value={dHub}
                      onChange={(e) => setDHub(e.target.value)}
                      className="gv-field bg-white font-medium"
                    >
                      <option value="Benz Circle">Benz Circle</option>
                      <option value="Bus Stand / Railway Station">Bus Stand / Railway Station</option>
                      <option value="Kanuru / Time Hospital">Kanuru / Time Hospital</option>
                      <option value="Bhavanipuram / Gollapudi">Bhavanipuram / Gollapudi</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="ref-d-upi" className="block text-sm font-bold text-ink">Google Pay / PhonePe UPI ID *</label>
                    <input
                      id="ref-d-upi"
                      type="text"
                      required
                      placeholder="9876543210@ybl"
                      value={dUpi}
                      onChange={(e) => setDUpi(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      className="w-1/2 px-3 whitespace-normal"
                      onClick={() => setDriverStep(1)}
                    >
                      Back
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      className="w-1/2 px-3 whitespace-normal"
                      onClick={() => {
                        if (!dVehicle.trim() || !dUpi.trim()) {
                          setFormError("Please enter vehicle number and UPI ID.");
                          return;
                        }
                        setFormError("");
                        setDriverStep(3);
                      }}
                    >
                      Next Step &rarr;
                    </Button>
                  </div>
                </div>
              )}

              {driverStep === 3 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-ink">KYC Verification Photos *</label>

                    <div className="grid grid-cols-2 gap-3">
                      {/* Selfie Upload */}
                      <label className="relative border-2 border-dashed border-ink/20 hover:border-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer bg-paper hover:bg-white transition-all">
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => handlePhotoSelect(e, setDSelfieFile, setDSelfiePreview)}
                        />
                        <Upload className="w-5 h-5 text-brand mb-1" />
                        <span className="text-xs font-bold text-ink">
                          {dSelfieFile ? "Selfie Attached" : "Driver Selfie"}
                        </span>
                      </label>

                      {/* Driving License Upload */}
                      <label className="relative border-2 border-dashed border-ink/20 hover:border-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer bg-paper hover:bg-white transition-all">
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => handlePhotoSelect(e, setDLicenseFile, setDLicensePreview)}
                        />
                        <Upload className="w-5 h-5 text-brand mb-1" />
                        <span className="text-xs font-bold text-ink">
                          {dLicenseFile ? "License Attached" : "License Photo"}
                        </span>
                      </label>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      className="w-1/2 px-3 whitespace-normal"
                      onClick={() => setDriverStep(2)}
                    >
                      Back
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={isSubmitting}
                      className="w-1/2 px-3 whitespace-normal"
                    >
                      {isSubmitting ? "Generating QR..." : "Get QR Code"}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </div>
        )}

        {/* ----------------- SCREEN 3: STUDENT WIZARD ----------------- */}
        {view === "STUDENT_WIZARD" && (
          <div className="gv-pg-card p-6 sm:p-10 max-w-lg mx-auto space-y-6">
            <div className="flex items-center justify-between border-b border-ink/10 pb-4">
              <div>
                <span className="text-xs font-bold text-brand uppercase tracking-[0.1em] block">
                  Step {studentStep} of 3
                </span>
                <h2 className="font-display font-bold text-xl text-ink">Campus Ambassador Registration</h2>
              </div>
              <button
                onClick={() => setView("WELCOME")}
                className={`inline-flex min-h-11 min-w-11 items-center justify-end rounded text-sm text-ink-muted hover:text-ink font-semibold ${focusRing}`}
              >
                Cancel
              </button>
            </div>

            {formError && (
              <div role="alert" className="bg-coral/10 border border-ink/20 p-3.5 rounded-2xl text-ink text-sm font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={submitStudentForm} className="space-y-4">
              {studentStep === 1 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="ref-s-name" className="block text-sm font-bold text-ink">Full Legal Name *</label>
                    <input
                      id="ref-s-name"
                      type="text"
                      required
                      placeholder="e.g. Sai Teja"
                      value={sName}
                      onChange={(e) => setSName(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="ref-s-age" className="block text-sm font-bold text-ink">Age *</label>
                    <input
                      id="ref-s-age"
                      type="number"
                      required
                      min={16}
                      max={35}
                      placeholder="e.g. 20"
                      value={sAge}
                      onChange={(e) => setSAge(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    className="w-full"
                    onClick={() => {
                      if (!sName.trim() || !sAge.trim()) {
                        setFormError("Please enter your name and age.");
                        return;
                      }
                      setFormError("");
                      setStudentStep(2);
                    }}
                  >
                    Continue to Step 2 &rarr;
                  </Button>
                </div>
              )}

              {studentStep === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="ref-s-college" className="block text-sm font-bold text-ink">College / University Name *</label>
                    <input
                      id="ref-s-college"
                      type="text"
                      required
                      placeholder="e.g. VR Siddhartha Engineering College"
                      value={sCollege}
                      onChange={(e) => setSCollege(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="ref-s-email" className="block text-sm font-bold text-ink">Gmail / Email Address *</label>
                    <input
                      id="ref-s-email"
                      type="email"
                      required
                      placeholder="student@gmail.com"
                      value={sEmail}
                      onChange={(e) => setSEmail(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="ref-s-phone" className="block text-sm font-bold text-ink">Mobile Phone Number *</label>
                    <input
                      id="ref-s-phone"
                      type="tel"
                      required
                      maxLength={10}
                      placeholder="10-digit mobile number"
                      value={sPhone}
                      onChange={(e) => setSPhone(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      className="w-1/2 px-3 whitespace-normal"
                      onClick={() => setStudentStep(1)}
                    >
                      Back
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      className="w-1/2 px-3 whitespace-normal"
                      onClick={() => {
                        if (!sCollege.trim() || !sEmail.trim() || !sPhone.trim()) {
                          setFormError("Please enter college name, email, and phone.");
                          return;
                        }
                        setFormError("");
                        setStudentStep(3);
                      }}
                    >
                      Next Step &rarr;
                    </Button>
                  </div>
                </div>
              )}

              {studentStep === 3 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="ref-s-upi" className="block text-sm font-bold text-ink">UPI ID for Payouts *</label>
                    <input
                      id="ref-s-upi"
                      type="text"
                      required
                      placeholder="username@upi / mobile@ybl"
                      value={sUpi}
                      onChange={(e) => setSUpi(e.target.value)}
                      className="gv-field"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-ink">Upload Student ID Card *</label>

                    <label className="relative border-2 border-dashed border-ink/20 hover:border-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer bg-paper hover:bg-white transition-all">
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handlePhotoSelect(e, setSIdFile, setSIdPreview)}
                      />
                      <Upload className="w-5 h-5 text-brand mb-1" />
                      <span className="text-xs font-bold text-ink">
                        {sIdFile ? "College ID Attached" : "Click to upload Student ID Card Photo"}
                      </span>
                    </label>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      className="w-1/2 px-3 whitespace-normal"
                      onClick={() => setStudentStep(2)}
                    >
                      Back
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={isSubmitting}
                      className="w-1/2 px-3 whitespace-normal"
                    >
                      {isSubmitting ? "Generating QR..." : "Get Ambassador QR"}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </div>
        )}

        {/* ----------------- SCREEN 4: LIVE DASHBOARD ----------------- */}
        {view === "DASHBOARD" && (
          <div className="space-y-8 max-w-2xl mx-auto">
            {/* Header Badge & Partner ID */}
            <div className="gv-pg-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="w-12 h-12 shrink-0 rounded-2xl bg-brand/10 text-brand flex items-center justify-center text-2xl font-bold">
                  {category === "STUDENT" ? <GraduationCap className="w-6 h-6 text-brand" /> : <Car className="w-6 h-6 text-brand" />}
                </div>
                <div className="min-w-0 break-words">
                  <h2 className="font-display font-bold text-xl text-ink">{partnerName}</h2>
                  <p className="text-xs text-ink/70">{partnerMeta}</p>
                </div>
              </div>

              <div className="text-right flex flex-col items-start sm:items-end">
                <span className="font-mono text-xs font-bold bg-ink text-white px-3 py-1 rounded-[10px]">
                  {partnerId}
                </span>
              </div>
            </div>

            {/* 4 Metric Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="gv-pg-card p-4 space-y-1">
                <span className="text-xs font-bold text-ink/60 uppercase tracking-[0.1em] block">
                  Referrals
                </span>
                <span className="font-display font-bold text-2xl text-ink block">
                  {metrics.count}
                </span>
                <span className="text-xs text-ink/60 block">Verified referrals</span>
              </div>

              <div className="gv-pg-card p-4 space-y-1">
                <span className="text-xs font-bold text-ink/60 uppercase tracking-[0.1em] block">
                  Total Earned
                </span>
                <span className="font-display font-bold text-2xl text-brand block">
                  ₹{metrics.earned}
                </span>
                <span className="text-xs text-ink/60 block">₹10 / referral</span>
              </div>

              <div className="gv-pg-card p-4 space-y-1">
                <span className="text-xs font-bold text-ink/60 uppercase tracking-[0.1em] block">
                  Declined
                </span>
                <span className="font-display font-bold text-2xl text-coral block">
                  {metrics.declined}
                </span>
                <span className="text-xs text-ink/60 block">Duplicates</span>
              </div>

              <div className="gv-pg-card p-4 space-y-1">
                <span className="text-xs font-bold text-ink/60 uppercase tracking-[0.1em] block">
                  Payout Cycle
                </span>
                <span className="font-display font-bold text-2xl text-brand block">
                  {daysLeftInMonth()} days
                </span>
                <span className="text-xs text-ink/60 block">Settlement due</span>
              </div>
            </div>

            {statsState !== "ok" && (
              <p role="status" className="text-sm text-ink-muted">
                {statsState === "loading"
                  ? "Updating your numbers..."
                  : "We could not update your numbers. Those shown may be out of date; we will keep trying."}
              </p>
            )}

            {/* Animated Milestone Track (Bright Royal Blue Gradient) */}
            <div className="bg-brand text-white p-6 rounded-[28px] space-y-4 border border-ink/20">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-white">Target Milestone (₹1,000 Bonus)</span>
                <span className="shrink-0 text-white font-semibold px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20">
                  100 Referrals
                </span>
              </div>

              <div className="relative w-full h-4 bg-white/20 rounded-full overflow-hidden border border-white/30 flex items-center p-0.5">
                <div
                  className="h-full bg-white rounded-full transition-all"
                  style={{ width: `${Math.min(100, Math.max(5, (metrics.count / 100) * 100))}%` }}
                />
              </div>

              <div className="flex justify-between gap-4 text-xs text-skymist font-bold">
                <span>{metrics.count} Referrals Completed</span>
                <span>{Math.max(0, 100 - metrics.count)} remaining for ₹1,000 bonus</span>
              </div>
            </div>

            {/* QR Code & Link Sharing Card */}
            <div className="gv-pg-card p-6 sm:p-8 space-y-6 text-center">
              <div className="space-y-1">
                <h3 className="font-display font-bold text-lg text-ink">Your Unique Referral QR Code</h3>
                <p className="text-xs text-ink/70">Show this QR code to customers or friends to scan directly.</p>
              </div>

              {/* Canvas QR rendering */}
              <div className="flex justify-center py-2">
                <canvas ref={qrCanvasRef} role="img" aria-label="QR code for your referral link" className="max-w-full rounded-2xl border border-ink/10" />
              </div>

              {qrFailed && (
                <p role="alert" className="text-sm text-ink">
                  The QR code could not load. Your referral link below still works; reload the page to try the code again.
                </p>
              )}

              {/* Copy Referral URL Input */}
              <div className="space-y-2 max-w-md mx-auto text-left">
                <label htmlFor="ref-link" className="block text-sm font-bold text-ink/60 uppercase tracking-[0.1em]">
                  Official Referral Link
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ref-link"
                    type="text"
                    readOnly
                    value={`${SITE_URL}/?ref=${encodeURIComponent(partnerId)}`}
                    onFocus={(e) => e.target.select()}
                    className={`min-h-11 min-w-0 flex-1 px-3 py-2.5 rounded-2xl border border-ink/20 text-xs font-mono font-bold text-ink bg-paper ${focusRing}`}
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={copyLink}
                    className="gap-1 shrink-0 text-xs font-bold"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? "Copied!" : "Copy"}</span>
                  </Button>
                </div>
                {copyFailed && (
                  <p role="alert" className="text-sm text-ink">Could not copy. Select the link and copy it yourself.</p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={shareWhatsApp}
                  className="w-full gap-2 text-xs font-bold bg-paper-deep hover:bg-paper text-ink"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Share on WhatsApp</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={resetRegistration}
                  className="w-full gap-2 text-xs font-bold border-ink/20"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Register Another Partner</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}
