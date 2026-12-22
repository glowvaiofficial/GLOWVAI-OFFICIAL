"use client";

import React, { useReducer, useRef, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Section, SectionTitle, RingNode, focusRing, pillGhost } from "@/components/home/shared";
import { ScanDial } from "@/components/motion/ScanDial";
import { AlertBadge, LensRing, ScoreRing, Steps } from "./parts";
import "./face-analysis.css";
import { analyse, detectFace, DEMOGRAPHIC_BASE_SCORES, AnalysisReport } from "@/lib/analysis";
import { parseUserAgent, fetchClientIP, requestLocationWithOSPermission } from "@/lib/clientInfo";
import { PRIVACY_STATEMENT, MEDICAL_NOTE } from "@/config/privacy-copy";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";
import { useCartStore } from "@/lib/store/cart";
import { bestsellerProducts } from "@/config/content";
import { routineProducts } from "@/config/home-content";
import { Camera, RotateCcw, ArrowRight, Sun, Glasses, UserRound, Upload, ExternalLink, Check, ShoppingBag, MessageCircle } from "lucide-react";

type FlowStep =
  | "SCAN_READY"
  | "CAMERA_RUNNING"
  | "ANALYSING"
  | "FACE_NOT_DETECTED"
  | "FORM_ENTRY"
  | "RESULT"
  | "CAMERA_DENIED";

interface FlowContext {
  step: FlowStep;
  sessionId: string;
  report: AnalysisReport | null;
  capturedImage: string | null;
  errorMessage: string;
  isSubmittingForm: boolean;
}

type FlowAction =
  | { type: "START_CAMERA" }
  | { type: "CAMERA_DENIED" }
  | { type: "ANALYSIS_START" }
  | { type: "FACE_NOT_DETECTED"; message: string }
  | { type: "FACE_DETECTED"; capturedImage: string }
  | { type: "FORM_SUBMIT_START" }
  | { type: "FORM_SUBMIT_SUCCESS"; report: AnalysisReport; sessionId: string }
  | { type: "RETAKE" };

function flowReducer(state: FlowContext, action: FlowAction): FlowContext {
  switch (action.type) {
    case "START_CAMERA":
      return { ...state, step: "CAMERA_RUNNING" };
    case "CAMERA_DENIED":
      return { ...state, step: "CAMERA_DENIED" };
    case "ANALYSIS_START":
      return { ...state, step: "ANALYSING" };
    case "FACE_NOT_DETECTED":
      return {
        ...state,
        step: "FACE_NOT_DETECTED",
        errorMessage: action.message || "Face not detected. Please capture or upload a photo with your face clearly in view.",
      };
    case "FACE_DETECTED":
      return { ...state, step: "FORM_ENTRY", capturedImage: action.capturedImage };
    case "FORM_SUBMIT_START":
      return { ...state, isSubmittingForm: true };
    case "FORM_SUBMIT_SUCCESS":
      return { ...state, isSubmittingForm: false, step: "RESULT", report: action.report, sessionId: action.sessionId };
    case "RETAKE":
      return { ...state, step: "SCAN_READY", report: null, capturedImage: null, errorMessage: "" };
    default:
      return state;
  }
}

const input =
  "w-full min-h-[52px] px-4 text-[17px] text-ink bg-white border-[1.5px] border-ink/25 rounded-[14px] placeholder:text-ink-light focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20";

const tips = [
  { Icon: Sun, t: "Face a window", d: "Even daylight gives the clearest photo." },
  { Icon: Glasses, t: "Remove glasses", d: "Nothing should cover your eyes or cheeks." },
  { Icon: UserRound, t: "Hair off your face", d: "Keep your forehead and jawline in view." },
];

// The scores come from the group chosen in the form (lib/analysis), not from the photo. Say so.
const SCORE_BASIS = "Today the scores are a typical estimate for the group you choose. They are not measured from your photo.";

const steps = [
  { t: "Take or upload a photo", d: "A basic check looks for skin tones in the frame. If it does not find enough, no report is made." },
  { t: "Add your details", d: "Name and mobile number are required. Email is optional. No account needed." },
  { t: "See your report", d: "Hydration, texture, tone and clarity, each out of 100, estimated for the group you choose." },
];

const UNREADABLE_PHOTO = "We could not open that file as a picture. Please choose another photo, such as a JPG or PNG.";

const uploadPill =
  "inline-flex min-h-[60px] cursor-pointer items-center justify-center gap-2 rounded-full border border-ink/15 bg-white px-6 text-lg font-semibold text-ink hover:border-brand hover:text-brand focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-[3px] focus-within:outline-brand";

const scoreLabels: { key: keyof AnalysisReport["subScores"]; label: string }[] = [
  { key: "hydration", label: "Hydration" },
  { key: "texture", label: "Texture" },
  { key: "tone", label: "Tone" },
  { key: "clarity", label: "Clarity" },
];

export function FaceAnalysisClient() {
  const [flow, dispatch] = useReducer(flowReducer, {
    step: "SCAN_READY",
    sessionId: "",
    report: null,
    capturedImage: null,
    errorMessage: "",
    isSubmittingForm: false,
  });

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    demographic: "girl_18_23",
    skinConcern: "hydration",
  });

  const [clientLocation, setClientLocation] = useState<string>("Vijayawada, AP");
  const [clientIp, setClientIp] = useState<string>("127.0.0.1");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [inAppBrowser, setInAppBrowser] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [addedAll, setAddedAll] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [offline, setOffline] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    headingRef.current?.focus();
  }, [flow.step]);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      const ua = navigator.userAgent || "";
      if (/FBAN|FBAV|Instagram/i.test(ua)) {
        setInAppBrowser(true);
      }
      fetchClientIP().then((ip) => setClientIp(ip));
    }
  }, []);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const handleOpenCamera = async () => {
    setCameraReady(false);
    dispatch({ type: "START_CAMERA" });
    trackEvent({ name: "scan_camera_open" });

    requestLocationWithOSPermission().then((loc) => {
      if (loc) setClientLocation(loc);
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch {
      dispatch({ type: "CAMERA_DENIED" });
      trackEvent({ name: "scan_camera_denied" });
    }
  };

  const handleShutterClick = () => {
    dispatch({ type: "ANALYSIS_START" });

    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");

    if (videoRef.current && ctx) {
      ctx.drawImage(videoRef.current, 0, 0, 640, 480);
    }

    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
    }

    const detection = detectFace(canvas);

    if (!detection.detected) {
      dispatch({ type: "FACE_NOT_DETECTED", message: detection.reason });
      return;
    }

    const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);
    dispatch({ type: "FACE_DETECTED", capturedImage: imageBase64 });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    dispatch({ type: "ANALYSIS_START" });

    const img = new window.Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext("2d");

      if (ctx) {
        ctx.drawImage(img, 0, 0, 640, 480);
      }

      const detection = detectFace(canvas);

      if (!detection.detected) {
        URL.revokeObjectURL(url);
        dispatch({ type: "FACE_NOT_DETECTED", message: detection.reason });
        return;
      }

      const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);
      URL.revokeObjectURL(url);
      dispatch({ type: "FACE_DETECTED", capturedImage: imageBase64 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      dispatch({ type: "FACE_NOT_DETECTED", message: UNREADABLE_PHOTO });
    };
    img.src = url;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const errMap: Record<string, string> = {};
    if (!form.name.trim()) errMap.name = "Please enter your full name";

    const cleanPhone = form.phone.replace(/\D/g, "");
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      errMap.phone = "Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9";
    }

    if (Object.keys(errMap).length > 0) {
      setErrors(errMap);
      return;
    }

    dispatch({ type: "FORM_SUBMIT_START" });

    const dummyCanvas = document.createElement("canvas");
    const report = await analyse(dummyCanvas, form.demographic);
    const sessionId = `scan-${Date.now()}`;

    const { browser, os } = parseUserAgent();

    const APPS_SCRIPT_URL =
      "https://script.google.com/macros/s/AKfycbwzeYeD59OvwAHSyJ4BAxQrwk44EP6FlJ6KyhTs8XYSjaLVPd3-Svg8EsMseSfVvNvw/exec";

    try {
      fetch(APPS_SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "create",
          data: {
            session_id: sessionId,
            name: form.name.trim(),
            phone: cleanPhone,
            email: form.email ? form.email.trim() : "",
            demographic: DEMOGRAPHIC_BASE_SCORES[form.demographic]?.label || form.demographic,
            skin_concern: form.skinConcern,
            image_base64: flow.capturedImage || "",
            overall_score: report.overall,
            sub_scores: report.subScores,
            location: clientLocation || "Vijayawada, AP",
            ip: clientIp || "127.0.0.1",
            browser: browser,
            os: os,
          },
        }),
        mode: "no-cors",
      }).catch(() => {});
    } catch {}

    dispatch({ type: "FORM_SUBMIT_SUCCESS", report, sessionId });
  };

  // Routine from our own range, in routine order.
  const routine = routineProducts
    .map((r) => bestsellerProducts.find((p) => p.slug === r.slug))
    .filter((p): p is (typeof bestsellerProducts)[number] => Boolean(p));

  const addProduct = (p: (typeof bestsellerProducts)[number]) =>
    addItem({
      id: p.id,
      slug: p.slug,
      name: p.name,
      size: p.size,
      price: p.price,
      mrp: p.originalPrice ?? p.price,
      image: getAssetPath(p.image),
    });

  const scanning = flow.step === "SCAN_READY" || flow.step === "CAMERA_RUNNING" || flow.step === "ANALYSING" || flow.step === "CAMERA_DENIED";

  const basis = flow.report?.demographicGroup ? DEMOGRAPHIC_BASE_SCORES[flow.report.demographicGroup]?.label : undefined;

  return (
    <div className="bg-paper text-ink">
      <p className="fa-notice">A cosmetic skin check, not a medical diagnosis.</p>

      {scanning && (
        <>
          <Section pad="tight" labelledBy="scan-title">
            <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
              <div className="lg:col-span-6">
                <Steps current={1} />
                <h1
                  id="scan-title"
                  ref={headingRef}
                  tabIndex={-1}
                  className="mt-6 font-bold text-[clamp(2.25rem,1.5rem+3.6vw,4.25rem)] leading-[1.06] tracking-[-0.035em] outline-none"
                >
                  Take a selfie. <span className="text-brand">Get a skin check.</span>
                </h1>
                <p className="mt-5 max-w-[46ch] text-[clamp(1.0625rem,1rem+0.4vw,1.25rem)] leading-[1.5] text-ink-muted">
                  Use your camera or upload a photo, add your details, and see a short report with a daily routine from our range.
                </p>
                <p className="mt-4 max-w-[52ch] rounded-[16px] bg-brand/[0.06] px-4 py-3 text-[15px]">{SCORE_BASIS}</p>
              </div>

              <div className="lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1">
                <div className="fa-night fa-enter p-3 sm:p-4">
                  {flow.step === "SCAN_READY" && (
                    <>
                      <div className="relative flex aspect-square flex-col items-center justify-center">
                        <ScanDial className="absolute inset-0 h-full w-full" />
                        <Camera className="relative h-10 w-10 text-[#9DC1FF]" aria-hidden="true" />
                        <p className="relative mt-3 text-sm text-white/80">Your camera is off</p>
                      </div>

                      {inAppBrowser && (
                        <div className="mb-3 space-y-2 rounded-[20px] bg-white p-4 text-[15px] text-ink">
                          <p>You are in an in-app browser. Open this page in Chrome or Safari for a better camera.</p>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(window.location.href);
                              setIsCopied(true);
                              setTimeout(() => setIsCopied(false), 2000);
                            }}
                            className={`inline-flex min-h-11 items-center gap-2 rounded font-semibold underline underline-offset-4 ${focusRing}`}
                          >
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                            {isCopied ? "Link copied" : "Copy page link"}
                          </button>
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Button variant="primary" size="lg" onClick={handleOpenCamera} className="gv-scanring w-full rounded-full">
                          <Camera className="h-5 w-5" aria-hidden="true" />
                          <span>Start camera</span>
                        </Button>
                        <label className={uploadPill}>
                          <Upload className="h-5 w-5" aria-hidden="true" />
                          <span>Upload a photo</span>
                          <input type="file" accept="image/*" onChange={handleFileUpload} className="sr-only" />
                        </label>
                      </div>
                    </>
                  )}

                  {flow.step === "CAMERA_RUNNING" && (
                    <>
                      <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] bg-[#050D2E] sm:aspect-square">
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          onLoadedData={() => setCameraReady(true)}
                          aria-label="Camera preview"
                          className="h-full w-full scale-x-[-1] object-cover"
                        />
                        {cameraReady ? (
                          <>
                            <div aria-hidden="true" className="fa-guide" />
                            <LensRing className="pointer-events-none absolute left-1/2 top-1/2 w-[92%] -translate-x-1/2 -translate-y-1/2" />
                            <p className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#050D2E]/80 px-4 py-1.5 text-[13px] font-medium">
                              Keep your face inside the circle
                            </p>
                          </>
                        ) : (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
                            <span aria-hidden="true" className="fa-spinner" />
                            <p role="status" className="font-semibold text-lg">Waiting for your camera</p>
                            <p className="text-sm text-white/80">If your browser asks, allow camera access.</p>
                          </div>
                        )}
                      </div>
                      <ul className="mt-3 flex flex-wrap justify-center gap-2">
                        {tips.map(({ t }) => (
                          <li key={t} className="rounded-full bg-white/10 px-3 py-1 text-[13px]">{t}</li>
                        ))}
                      </ul>
                      <Button variant="primary" size="lg" onClick={handleShutterClick} disabled={!cameraReady} data-always="" className="gv-scanring mt-4 mb-1 w-full rounded-full">
                        <Camera className="h-5 w-5" aria-hidden="true" />
                        <span>Take photo</span>
                      </Button>
                    </>
                  )}

                  {flow.step === "ANALYSING" && (
                    <div role="status" aria-live="polite" className="relative flex aspect-square flex-col items-center justify-center px-6 text-center">
                      <ScanDial className="absolute inset-0 h-full w-full" />
                      <p className="relative font-semibold text-2xl">Checking your photo</p>
                    </div>
                  )}

                  {flow.step === "CAMERA_DENIED" && (
                    <div className="space-y-4 rounded-[20px] bg-white p-6 text-center text-ink sm:p-8">
                      <AlertBadge />
                      <p className="font-semibold text-xl">We could not open your camera</p>
                      <p className="text-ink-muted">Allow camera access in your browser, or upload a photo instead.</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Button variant="primary" size="md" onClick={() => dispatch({ type: "RETAKE" })} className="w-full rounded-full">
                          Try again
                        </Button>
                        <label className={uploadPill}>
                          <Upload className="h-5 w-5" aria-hidden="true" />
                          <span>Upload a photo</span>
                          <input type="file" accept="image/*" onChange={handleFileUpload} className="sr-only" />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 lg:row-start-2">
                <ul className="border-t border-ink/15">
                  {tips.map(({ Icon, t, d }) => (
                    <li key={t} className="flex items-center gap-4 border-b border-ink/15 py-4">
                      <Icon className="h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-lg leading-tight">{t}</p>
                        <p className="text-[15px] text-ink-muted">{d}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-6 max-w-[56ch] space-y-2 text-[14px] leading-relaxed text-ink-muted">
                  <p>We use your camera to take a photo for your skin check. {PRIVACY_STATEMENT}</p>
                  <p>The scan is for users aged 18 and over.</p>
                  <p>{MEDICAL_NOTE}</p>
                </div>
              </div>
            </div>
          </Section>

          <Section tone="deep" pad="tight" labelledBy="how-title">
            <SectionTitle id="how-title">How it works</SectionTitle>
            <ol className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6">
              {steps.map((s, i) => (
                <li key={s.t} className="fa-card gv-reveal p-6">
                  <RingNode>{i + 1}</RingNode>
                  <h3 className="mt-5 font-semibold text-xl">{s.t}</h3>
                  <p className="mt-2 text-[15px] text-ink-muted">{s.d}</p>
                </li>
              ))}
            </ol>
          </Section>
        </>
      )}

      {flow.step === "FACE_NOT_DETECTED" && (
        <Section pad="md" labelledBy="nf-title">
          <div className="fa-card fa-enter mx-auto max-w-[560px] p-6 text-center sm:p-8">
            <AlertBadge />
            <h1 id="nf-title" ref={headingRef} tabIndex={-1} className="mt-4 font-semibold text-3xl outline-none">
              {flow.errorMessage === UNREADABLE_PHOTO ? "We could not read that photo" : "We could not find a face"}
            </h1>
            <p role="alert" className="mt-2 text-ink-muted">
              {flow.errorMessage || "We could not detect a face in the photo. No score was made."}
            </p>
            <p className="mt-2 text-[15px] text-ink-muted">No report was made and the photo was not sent.</p>
            <ul className="mt-5 space-y-2 text-left">
              {["Centre your face in the frame", "Face a window for daylight", "Take the photo when your face is clear"].map((t) => (
                <li key={t} className="flex items-center gap-3 rounded-[16px] bg-brand/[0.05] px-4 py-3">
                  <Check className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <Button variant="primary" size="lg" onClick={() => dispatch({ type: "RETAKE" })} className="mt-6 w-full rounded-full">
              Try again
            </Button>
          </div>
        </Section>
      )}

      {flow.step === "FORM_ENTRY" && (
        <Section pad="tight" labelledBy="form-title">
          <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <Steps current={2} />
              <h1 id="form-title" ref={headingRef} tabIndex={-1} className="mt-6 font-bold text-[clamp(2rem,1.4rem+3vw,3.5rem)] leading-[1.05] tracking-[-0.03em] outline-none">
                Photo accepted. Add your details.
              </h1>
              {flow.capturedImage && (
                <div className="gv-ring fa-enter relative mt-7 aspect-square w-[200px] overflow-hidden rounded-full bg-paper-deep">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={flow.capturedImage} alt="Your photo" className="h-full w-full object-cover" />
                </div>
              )}
              <p className="mt-6 max-w-[46ch] text-[15px]">
                A basic check found skin tones in the middle of your photo. It does not identify faces or measure your skin.
              </p>
              <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed text-ink-muted">{PRIVACY_STATEMENT}</p>
              <p className="mt-2 max-w-[46ch] text-[14px] text-ink-light">{MEDICAL_NOTE}</p>
              <button
                type="button"
                onClick={() => dispatch({ type: "RETAKE" })}
                className={`${pillGhost} mt-4`}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Use a different photo
              </button>
            </div>

            <form onSubmit={handleFormSubmit} noValidate className="fa-card fa-enter fa-enter-2 space-y-5 p-6 sm:p-8 lg:col-span-7">
              <div>
                <label htmlFor="fa-name" className="block text-sm font-semibold">Full name</label>
                <input id="fa-name" type="text" autoComplete="name" required placeholder="Ananya Roy" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={!!errors.name} aria-describedby={errors.name ? "fa-name-err" : undefined} className={`${input} mt-2`} />
                {errors.name && <p id="fa-name-err" role="alert" className="mt-1 text-sm text-[#9B1C1C]">{errors.name}</p>}
              </div>

              <div>
                <label htmlFor="fa-phone" className="block text-sm font-semibold">Mobile number</label>
                <div className="mt-2 flex gap-2">
                  <span className="inline-flex items-center rounded-[14px] border-[1.5px] border-ink/25 bg-paper px-4 font-semibold text-ink-muted">+91</span>
                  <input id="fa-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} required placeholder="9876543210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "fa-phone-err" : undefined} className={input} />
                </div>
                {errors.phone && <p id="fa-phone-err" role="alert" className="mt-1 text-sm text-[#9B1C1C]">{errors.phone}</p>}
              </div>

              <div>
                <label htmlFor="fa-email" className="block text-sm font-semibold">Email <span className="font-normal text-ink-muted">(optional)</span></label>
                <input id="fa-email" type="email" autoComplete="email" placeholder="ananya@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${input} mt-2`} />
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="fa-demo" className="block text-sm font-semibold">Who is this scan for?</label>
                  <select id="fa-demo" value={form.demographic} onChange={(e) => setForm({ ...form, demographic: e.target.value })} aria-describedby="fa-demo-note" className={`${input} mt-2`}>
                    {Object.entries(DEMOGRAPHIC_BASE_SCORES).map(([key, val]) => (
                      <option key={key} value={key}>{val.label}</option>
                    ))}
                  </select>
                  <p id="fa-demo-note" className="mt-1 text-[13px] text-ink-muted">Your scores are estimated from this choice.</p>
                </div>
                <div>
                  <label htmlFor="fa-concern" className="block text-sm font-semibold">Main skin concern</label>
                  <select id="fa-concern" value={form.skinConcern} onChange={(e) => setForm({ ...form, skinConcern: e.target.value })} aria-describedby="fa-concern-note" className={`${input} mt-2`}>
                    <option value="hydration">Dryness and dehydration</option>
                    <option value="acne">Breakouts and oil</option>
                    <option value="pigmentation">Dark spots</option>
                    <option value="aging">Fine lines</option>
                    <option value="sensitive">Redness and sensitivity</option>
                  </select>
                  <p id="fa-concern-note" className="mt-1 text-[13px] text-ink-muted">Sent with your details. It does not change the scores today.</p>
                </div>
              </div>

              {offline && (
                <p role="status" className="rounded-[16px] bg-brand/[0.06] px-4 py-3 text-[15px]">
                  You are offline. You can still see your report, but your details and photo may not reach us.
                </p>
              )}

              <Button type="submit" variant="primary" size="lg" disabled={flow.isSubmittingForm} className="w-full rounded-full">
                <span>{flow.isSubmittingForm ? "Making your report..." : "Get my report"}</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Button>
            </form>
          </div>
        </Section>
      )}

      {flow.step === "RESULT" && flow.report && (
        <>
          <Section pad="tight" labelledBy="result-title">
            <Steps current={3} />
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <h1 id="result-title" ref={headingRef} tabIndex={-1} className="font-bold text-[clamp(2rem,1.4rem+3vw,3.5rem)] leading-[1.05] tracking-[-0.03em] outline-none">
                Here is your skin check.
              </h1>
              <button type="button" onClick={() => dispatch({ type: "RETAKE" })} className={`${pillGhost} min-h-[48px] font-semibold`}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                New scan
              </button>
            </div>

            <div className="mt-8 grid grid-cols-1 items-start gap-x-10 gap-y-8 lg:grid-cols-12">
              <div className="fa-night fa-enter flex flex-col items-center p-6 text-center sm:p-8 lg:col-span-5">
                <p className="rounded-full border border-white/30 px-4 py-1 text-[13px] font-semibold">Estimated, not validated</p>
                <div className="relative mt-4 flex aspect-square w-full max-w-[340px] items-center justify-center">
                  <ScanDial className="absolute inset-0 h-full w-full opacity-60" />
                  <ScoreRing value={flow.report.overall} size={200} stroke={10} big onNight />
                </div>
                <p className="mt-3 text-sm uppercase tracking-[0.12em] text-white/80">
                  <span className="sr-only">Overall score: {flow.report.overall} </span>out of 100, overall
                </p>
                <p className="mt-4 max-w-[40ch] text-[15px] leading-relaxed text-white/90">
                  {basis ? `A typical estimate for the group you chose: ${basis}. ` : ""}It was not measured from your photo.
                </p>
              </div>

              <div className="lg:col-span-7">
                <ul className="grid grid-cols-2 gap-3 sm:gap-4">
                  {scoreLabels.map(({ key, label }) => {
                    const v = flow.report!.subScores[key];
                    return (
                      <li key={key} className="fa-card fa-enter fa-enter-2 flex flex-col items-center p-4 text-center sm:flex-row sm:gap-4 sm:p-5 sm:text-left">
                        <div role="progressbar" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
                          <ScoreRing value={v} size={84} stroke={6} />
                        </div>
                        <div className="mt-2 sm:mt-0">
                          <p className="font-semibold text-lg leading-tight">{label}</p>
                          <p className="text-[13px] text-ink-muted">out of 100</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-8">
                  <h2 className="font-semibold text-xl">Standard note for this score range</h2>
                  <p className="mt-2 max-w-[56ch] text-lg leading-snug">{flow.report.summary}</p>
                </div>
                {flow.report.concerns.length > 0 && (
                  <div className="mt-6">
                    <h2 className="font-semibold text-xl">Common things to focus on</h2>
                    <ul className="mt-3 flex flex-col gap-2">
                      {flow.report.concerns.map((c) => (
                        <li key={c} className="flex items-start gap-3 rounded-[16px] bg-brand/[0.06] px-4 py-3">
                          <span aria-hidden="true" className="mt-[0.55em] h-2 w-2 shrink-0 rounded-full bg-brand" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-6 max-w-[56ch] text-[14px] text-ink-light">{MEDICAL_NOTE}</p>
              </div>
            </div>
          </Section>

          <Section tone="deep" pad="md" labelledBy="routine-title">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <SectionTitle id="routine-title">A daily routine.</SectionTitle>
                <p className="mt-3 max-w-[52ch] text-ink-muted">From our own range. Every report shows the same routine; it is not chosen from your scores.</p>
              </div>
              <Button
                variant="primary"
                size="lg" className="rounded-full"
                onClick={() => {
                  routine.forEach(addProduct);
                  setAddedAll(true);
                  setTimeout(() => setAddedAll(false), 2500);
                }}
              >
                {addedAll ? <Check className="h-5 w-5" aria-hidden="true" /> : <ShoppingBag className="h-5 w-5" aria-hidden="true" />}
                <span aria-live="polite">{addedAll ? "Routine added to bag" : "Add full routine"}</span>
              </Button>
            </div>

            <ul className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
              {routine.map((p) => (
                <li key={p.id} className="fa-card fa-card-link gv-reveal flex flex-col p-3">
                  <Link href={`/product/${p.slug}`} className={`block rounded ${focusRing}`}>
                    <div className="relative aspect-[4/5] overflow-hidden rounded-[18px] bg-paper">
                      <Image src={getAssetPath(p.image)} alt={p.altText} fill sizes="(max-width: 1024px) 50vw, 25vw" className="object-cover" />
                    </div>
                    <h3 className="mt-3 font-semibold text-base leading-snug">{p.name}</h3>
                  </Link>
                  <p className="mt-1 font-semibold">
                    {formatPrice(p.price)}
                    {p.originalPrice && p.originalPrice > p.price && <span className="ml-2 text-sm font-normal text-ink-light line-through">{formatPrice(p.originalPrice)}</span>}
                  </p>
                  <button
                    type="button"
                    onClick={() => addProduct(p)}
                    className={`mt-3 min-h-[44px] rounded-full bg-brand text-sm font-semibold text-white hover:bg-brand-dark ${focusRing}`}
                  >
                    Add to bag
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-10 flex flex-col gap-4 border-t border-ink/20 pt-6 sm:flex-row sm:items-center">
              <a
                href={`https://wa.me/918977855998?text=${encodeURIComponent(`Hello GLOW VAI, I did the face scan (score ${flow.report.overall}/100). Please help me order my routine.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-11 items-center gap-2 rounded font-semibold underline underline-offset-[5px] ${focusRing}`}
              >
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                Order on WhatsApp
              </a>
              <Link href="/shop" className={`inline-flex min-h-11 items-center gap-2 rounded font-medium underline decoration-ink/30 underline-offset-[5px] hover:decoration-ink ${focusRing}`}>
                Browse the full shop
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
