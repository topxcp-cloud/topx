'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Camera, Check, CircleAlert, LoaderCircle, ScanLine, UserCheck } from 'lucide-react';
import type { EventCheckInResponse } from '../../src/types';
import styles from './events.module.css';

type CheckInResult = {
  kind: 'checked-in' | 'already-checked-in' | 'error';
  message: string;
  response?: EventCheckInResponse;
};

interface AttendanceScannerProps {
  onCheckIn: (ticketNumber: string) => Promise<EventCheckInResponse>;
}

export function AttendanceScanner({ onCheckIn }: AttendanceScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const checkInRef = useRef(onCheckIn);
  const processingRef = useRef(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'ready' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CheckInResult | null>(null);

  useEffect(() => {
    checkInRef.current = onCheckIn;
  }, [onCheckIn]);

  useEffect(() => {
    if (!cameraActive) return;
    let cancelled = false;
    let stopScanner: (() => void) | undefined;

    const startScanner = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is not available in this browser. Use manual ticket entry instead.');
        }
        const { BrowserCodeReader, BrowserQRCodeReader } = await import('@zxing/browser');
        const devices = await BrowserCodeReader.listVideoInputDevices();
        if (!devices.length) throw new Error('No camera was found. Enter the ticket number manually.');
        setCameraDevices(devices);
        const video = videoRef.current;
        if (!video) return;
        const deviceId = devices.some(device => device.deviceId === selectedCameraId)
          ? selectedCameraId
          : devices[0].deviceId;
        const reader = new BrowserQRCodeReader(undefined, {
          delayBetweenScanAttempts: 100,
          delayBetweenScanSuccess: 400
        });
        const controls = await reader.decodeFromVideoDevice(deviceId, video, result => {
          if (!result || processingRef.current) return;
          void submitTicket(result.getText());
        });
        stopScanner = () => controls.stop();
        if (cancelled) {
          stopScanner();
          return;
        }
        setCameraStatus('ready');
      } catch (error) {
        if (cancelled) return;
        setCameraError(error instanceof Error ? error.message : 'Could not start the camera.');
        setCameraStatus('error');
        setCameraActive(false);
      }
    };

    void startScanner();
    return () => {
      cancelled = true;
      stopScanner?.();
    };
  }, [cameraActive, selectedCameraId]);

  const submitTicket = async (rawTicketNumber: string) => {
    const value = rawTicketNumber.trim();
    if (!value || processingRef.current) return;
    processingRef.current = true;
    setBusy(true);
    setResult(null);
    try {
      const response = await checkInRef.current(value);
      setTicketNumber(response.attendee.ticketNumber);
      setResult({
        kind: response.alreadyCheckedIn ? 'already-checked-in' : 'checked-in',
        message: response.alreadyCheckedIn ? 'This ticket was already checked in.' : 'Attendance recorded.',
        response
      });
    } catch (error) {
      setResult({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Could not check in this ticket.'
      });
    } finally {
      setBusy(false);
      window.setTimeout(() => {
        processingRef.current = false;
      }, 1200);
    }
  };

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitTicket(ticketNumber);
  };

  return (
    <div className={styles.scannerPanel}>
      <div className={styles.scannerHeader}>
        <div>
          <h3><ScanLine size={17} /> Attendance check-in</h3>
          <p>Scan the QR code on the ticket, or enter its ticket number manually.</p>
        </div>
        <button
          className={styles.exportButton}
          type="button"
          onClick={() => {
            setCameraError('');
            setCameraStatus('starting');
            setCameraActive(active => !active);
          }}
        >
          <Camera size={15} /> {cameraActive ? 'Stop camera' : 'Start camera'}
        </button>
      </div>
      {cameraActive ? (
        <>
          {cameraDevices.length > 1 ? (
            <label className={styles.control}>
              <span>Camera</span>
              <select value={selectedCameraId || cameraDevices[0].deviceId} onChange={event => setSelectedCameraId(event.target.value)}>
                {cameraDevices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Camera ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className={styles.cameraFrame}>
            <video ref={videoRef} autoPlay muted playsInline />
            {cameraStatus === 'starting' ? <span className={styles.cameraOverlay}><LoaderCircle size={16} /> Starting camera…</span> : null}
          </div>
        </>
      ) : null}
      {cameraError ? <p className={styles.scannerCameraError}><CircleAlert size={15} /> {cameraError}</p> : null}
      {cameraActive && cameraStatus === 'ready' ? <p className={styles.scannerHint}>Camera ready. Keep the whole QR code in view, hold it steady, and avoid glare.</p> : null}
      <form className={styles.manualTicketForm} onSubmit={handleManualSubmit}>
        <label className={styles.control}>
          <span>Ticket number</span>
          <input
            value={ticketNumber}
            onChange={event => setTicketNumber(event.target.value)}
            placeholder="e.g. TOPX-1234"
            autoComplete="off"
          />
        </label>
        <button className={styles.primaryButton} type="submit" disabled={busy || !ticketNumber.trim()}>
          {busy ? <LoaderCircle size={15} /> : <UserCheck size={15} />}
          {busy ? 'Checking…' : 'Check in'}
        </button>
      </form>
      {result ? (
        <div className={`${styles.checkInResult} ${styles[`checkInResult_${result.kind}`]}`} role="status" aria-live="polite">
          {result.kind === 'error' ? <CircleAlert size={17} /> : result.kind === 'checked-in' ? <Check size={17} /> : <CircleAlert size={17} />}
          <div>
            <strong>{result.message}</strong>
            {result.response ? (
              <span>
                {result.response.attendee.name} · {result.response.attendee.ticketNumber} ·{' '}
                {new Date(result.response.checkedInAt).toLocaleString()}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
