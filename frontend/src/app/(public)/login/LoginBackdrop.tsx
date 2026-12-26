/** Kepekatan pita biru: 1 = penuh, makin kecil makin samar. */
const RIBBON_OPACITY = 0.9;

// Ujung pita di tengah melengkung ke dalam agar selalu tertutup kartu, termasuk di layar lebar.
const SHAPES = {
  leftMain: 'M0 467 L474 315 C550 290 630 298 690 324 L474 453 L115 668 L0 740 Z',
  leftFold: 'M115 668 L474 453 L690 324 L800 350 L800 563 L602 617 L474 621 C360 624 230 634 115 668 Z',
  leftLower: 'M0 740 L115 668 C230 634 360 624 474 621 L602 617 L474 652 L0 781 Z',
  rightBack: 'M800 432 L1126 293 L1374 187 L1126 417 L950 581 L800 560 Z',
  rightDark:
    'M950 581 L1126 417 L1374 187 L1494 78 Q1508 66 1512 66 C1440 172 1382 300 1326 452 L1307 496 Q1302 509 1289 513 L1126 573 C1070 594 1005 602 950 581 Z',
  rightMain: 'M1512 66 Q1520 62 1530 59 L1600 36 L1600 332 L1326 452 C1382 300 1440 172 1512 66 Z',
  rightLower: 'M1326 452 L1600 332 L1600 448 L1340 446 Z',
} as const;

/** Latar halaman login: pita biru berlipat di atas bidang terang. Murni hiasan. */
export default function LoginBackdrop() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="login-base" x1="0" y1="0" x2="1600" y2="900" gradientUnits="userSpaceOnUse">
          <stop stopColor="#DCE7F8" />
          <stop offset="0.5" stopColor="#E6EFFA" />
          <stop offset="1" stopColor="#D6E3F3" />
        </linearGradient>
        <linearGradient id="login-left-main" x1="180" y1="400" x2="300" y2="590" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5F8DBF" />
          <stop offset="0.6" stopColor="#5482B6" />
          <stop offset="1" stopColor="#6F9DCD" />
        </linearGradient>
        <linearGradient id="login-left-fold" x1="290" y1="540" x2="370" y2="650" gradientUnits="userSpaceOnUse">
          <stop stopColor="#365F92" />
          <stop offset="0.55" stopColor="#4672A6" />
          <stop offset="1" stopColor="#7AA5D2" />
        </linearGradient>
        <linearGradient id="login-left-lower" x1="60" y1="740" x2="500" y2="630" gradientUnits="userSpaceOnUse">
          <stop stopColor="#83ADD8" />
          <stop offset="0.45" stopColor="#618FC2" />
          <stop offset="1" stopColor="#41699B" />
        </linearGradient>
        <linearGradient id="login-right-back" x1="1190" y1="250" x2="1260" y2="330" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5B89BC" />
          <stop offset="1" stopColor="#82ADD8" />
        </linearGradient>
        <linearGradient id="login-right-dark" x1="1400" y1="180" x2="1170" y2="560" gradientUnits="userSpaceOnUse">
          <stop stopColor="#355D90" />
          <stop offset="0.5" stopColor="#40699D" />
          <stop offset="1" stopColor="#5381B4" />
        </linearGradient>
        <linearGradient id="login-right-main" x1="1480" y1="110" x2="1540" y2="360" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6492C5" />
          <stop offset="0.6" stopColor="#5583B8" />
          <stop offset="1" stopColor="#7FAAD6" />
        </linearGradient>
        <linearGradient id="login-right-lower" x1="1480" y1="380" x2="1500" y2="450" gradientUnits="userSpaceOnUse">
          <stop stopColor="#365F92" />
          <stop offset="1" stopColor="#4C78AB" />
        </linearGradient>
        <radialGradient id="login-glow">
          <stop stopColor="#DCEBF8" stopOpacity="0.7" />
          <stop offset="0.45" stopColor="#A9C8E6" stopOpacity="0.4" />
          <stop offset="1" stopColor="#A9C8E6" stopOpacity="0" />
        </radialGradient>
        <filter id="login-blur" x="-20%" y="-60%" width="140%" height="220%">
          <feGaussianBlur stdDeviation="34" />
        </filter>
        {Object.entries(SHAPES).map(([name, d]) => (
          <clipPath key={name} id={`login-clip-${name}`}>
            <path d={d} />
          </clipPath>
        ))}
      </defs>

      <rect width="1600" height="900" fill="url(#login-base)" />

      {/* Bidang tipis dan garis bantu di belakang pita */}
      <path d="M0 215 L232 92 L800 403 L800 645 Z" fill="#FFFFFF" fillOpacity="0.22" />
      <path d="M1326 452 L1600 588 L1060 811 L800 600 Z" fill="#FFFFFF" fillOpacity="0.28" />
      <g stroke="#FFFFFF" strokeOpacity="0.75" strokeWidth="1.5">
        <path d="M70 0 L232 92 L800 403" />
        <path d="M410 0 L232 92 L0 215 L290 368" />
        <path d="M90 900 L800 580" />
        <path d="M800 320 L1412 0" />
        <path d="M1340 452 L1600 588 L800 919" />
        <path d="M800 462 L1600 868" />
      </g>
      <g stroke="#9DBFE6" strokeOpacity="0.45">
        <path d="M90 0 V440 M232 92 V390 M0 359 H290 M248 720 V900" />
        <path d="M1268 0 V230 M1430 0 V130 M1401 450 V900 M1535 450 V900" />
      </g>

      <g opacity={RIBBON_OPACITY}>
        <g filter="url(#login-blur)" fill="#5C8CC8" fillOpacity="0.55">
          <path d="M0 770 L474 645 L474 700 L0 830 Z" />
          <path d="M1126 560 L1310 490 L1600 450 L1600 490 L1330 540 L1126 640 Z" />
        </g>

        <path d={SHAPES.leftMain} fill="url(#login-left-main)" />
        <path d={SHAPES.leftFold} fill="url(#login-left-fold)" />
        <path d={SHAPES.leftLower} fill="url(#login-left-lower)" />
        <path d={SHAPES.rightBack} fill="url(#login-right-back)" />
        <path d={SHAPES.rightDark} fill="url(#login-right-dark)" />
        <path d={SHAPES.rightLower} fill="url(#login-right-lower)" />
        <path d={SHAPES.rightMain} fill="url(#login-right-main)" />

        {/* Pantulan cahaya, dibatasi di dalam lipatannya masing-masing */}
        <g fill="url(#login-glow)">
          <g clipPath="url(#login-clip-leftMain)">
            <ellipse rx="215" ry="62" transform="translate(300 557) rotate(-31)" />
            <ellipse rx="130" ry="46" fillOpacity="0.55" transform="translate(70 446) rotate(-18)" />
          </g>
          <g clipPath="url(#login-clip-leftFold)">
            <ellipse rx="150" ry="46" fillOpacity="0.6" transform="translate(440 622) rotate(-4)" />
          </g>
          <g clipPath="url(#login-clip-leftLower)">
            <ellipse rx="170" ry="34" transform="translate(150 742) rotate(-15)" />
          </g>
          <g clipPath="url(#login-clip-rightBack)">
            <ellipse rx="150" ry="52" transform="translate(1180 367) rotate(-43)" />
          </g>
          <g clipPath="url(#login-clip-rightMain)">
            <ellipse rx="190" ry="70" transform="translate(1575 342) rotate(-24)" />
            <ellipse rx="150" ry="36" fillOpacity="0.45" transform="translate(1400 270) rotate(-65)" />
          </g>
        </g>

        <g stroke="#D3E4F4" strokeWidth="1.5" strokeOpacity="0.8">
          <path d="M0 467 L474 315 C550 290 630 298 690 324" />
          <path d="M0 740 L115 668 L474 453 L690 324" />
          <path d="M115 668 C230 634 360 624 474 621 L602 617" />
          <path d="M0 781 L474 652 L602 617" />
          <path d="M1126 417 L1374 187" />
          <path d="M1512 66 C1440 172 1382 300 1326 452 L1600 332" />
          <path d="M1512 66 Q1520 62 1530 59 L1600 36" />
        </g>
      </g>
    </svg>
  );
}
