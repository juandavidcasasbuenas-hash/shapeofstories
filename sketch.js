let storyInput, generateBtn;
let storyData = null;
let curvePoints = [];
let icons = [];
let llmQuestionEl, characterChoicesEl, errorEl;
let saveBtn;
let animateProgress = 0; // 0..1
let hoveredIdx = -1;

// Layout margins
const MARGIN_LEFT = 110;
const MARGIN_RIGHT = 110;
const MARGIN_TOP = 90;
const MARGIN_BOTTOM = 110;

function setup() {
  let cnv = createCanvas(800, 400);
  cnv.parent("canvas-container");
  storyInput = select("#storyInput");
  generateBtn = select("#generateBtn");
  llmQuestionEl = select("#llm-question");
  characterChoicesEl = select("#character-choices");
  errorEl = select("#error");
  saveBtn = select("#saveBtn");
  generateBtn.mousePressed(startTwoStepFlow);
  if (saveBtn) saveBtn.mousePressed(() => saveCanvas('story-arc', 'png'));
  textFont("Helvetica");
  noLoop();

  // Make canvas responsive
  windowResized();
}

function setLoading(isLoading, text = "") {
  if (isLoading) {
    generateBtn.attribute("disabled", "true");
    const label = text || "Loading…";
    generateBtn.html(`<span class="spinner"></span> <span class="btn-label">${label}</span>`);
  } else {
    generateBtn.removeAttribute("disabled");
    generateBtn.html("Generate Story Arc");
  }
}

function resetState() {
  storyData = null;
  curvePoints = [];
  icons = [];
  if (llmQuestionEl) llmQuestionEl.html("");
  if (characterChoicesEl) characterChoicesEl.html("");
  if (errorEl) { errorEl.style("display", "none"); errorEl.html(""); }
  redraw();
}

async function startTwoStepFlow() {
  const storyName = storyInput.value().trim();
  if (!storyName) return alert("Please enter a story name!");
  resetState();

  // Step 1: Ask the model for a question + character options
  const step1Prompt = `You are helping create a Vonnegut-style Shape of a Story visualization for the story "${storyName}".
Return ONLY JSON with the following schema, no commentary:
{
  "question": "Which character should we chart?",
  "characters": [
    {"name": "<character1>"},
    {"name": "<character2>"},
    {"name": "<character3>"}
  ]
}
Prefer the 2-5 most salient characters. Do not include duplicates.`;

  setLoading(true, "Thinking…");
  try {
    const data1 = await callOpenAI(step1Prompt);
    const text1 = data1.choices?.[0]?.message?.content || "";
    const step1 = safeParseJson(text1);

    if (llmQuestionEl) llmQuestionEl.html(step1.question || "Choose a character:");
    if (characterChoicesEl) {
      characterChoicesEl.html("");
      const list = (step1.characters || []).slice(0, 6);
      list.forEach((c, idx) => {
        const btn = createButton(c.name);
        btn.parent(characterChoicesEl);
        btn.mousePressed(() => handleCharacterChoice(storyName, c.name));
        btn.style("background", "rgba(15,23,42,0.7)");
        btn.style("color", "#e5e7eb");
        btn.style("borderRadius", "10px");
        btn.style("padding", "8px 10px");
        btn.style("border", "1px solid rgba(148,163,184,0.25)");
        btn.style("cursor", "pointer");
      });
    }
  } catch (e) {
    console.error(e);
    showError("Error getting character options.", e, e?.responseData);
  } finally {
    setLoading(false);
  }
}

async function handleCharacterChoice(storyName, characterName) {
  setLoading(true, "Drawing arc…");
  try {
    const step2Prompt = `We are doing a Vonnegut-style "Shape of a Story" analysis for "${storyName}" focusing on the character "${characterName}".
Return ONLY JSON with the following schema and nothing else:
{
  "character": "${characterName}",
  "points": [
    {"x": 0, "fortune": -5..5, "event": "<event>", "icon": "<emoji>"},
    {"x": 0.25, "fortune": -5..5, "event": "<event>", "icon": "<emoji>"},
    {"x": 0.5, "fortune": -5..5, "event": "<event>", "icon": "<emoji>"},
    {"x": 0.75, "fortune": -5..5, "event": "<event>", "icon": "<emoji>"},
    {"x": 1, "fortune": -5..5, "event": "<event>", "icon": "<emoji>"}
  ]
}
Rules:
- fortune must be a number between -5 (worst) and +5 (best)
- x must be strictly increasing from 0 to 1 inclusive
- pick evocative emoji icons that visually complement the event
- keep event labels short (1-3 words)`;

    const data2 = await callOpenAI(step2Prompt);
    const text2 = data2.choices?.[0]?.message?.content || "";
    storyData = safeParseJson(text2);
    prepareCurve();
    startAnimation();
  } catch (e) {
    console.error(e);
    showError("Error generating arc.", e, e?.responseData);
  } finally {
    setLoading(false);
  }
}

async function callOpenAI(prompt) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-5-mini-2025-08-07",
      messages: [{ role: "user", content: prompt }],
      temperature: 1,
    }),
  });
  let respBodyText = "";
  try { respBodyText = await response.text(); } catch (_) {}
  if (!response.ok) {
    const err = new Error(`HTTP ${response.status}`);
    err.responseData = respBodyText;
    throw err;
  }
  try {
    return JSON.parse(respBodyText);
  } catch (e) {
    const err = new Error("Invalid JSON from API");
    err.responseData = respBodyText;
    throw err;
  }
}

function safeParseJson(text) {
  // Try direct parse first
  try {
    return JSON.parse(text);
  } catch (_) {}

  // Strip code fences if present
  const fenced = text.match(/```(?:json)?([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    try {
      return JSON.parse(fenced[1]);
    } catch (_) {}
  }

  // Fallback: extract first {...} block
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    const maybe = text.slice(start, end + 1);
    try {
      return JSON.parse(maybe);
    } catch (_) {}
  }

  throw new Error("Failed to parse JSON from model response");
}

function showError(message, errorObj, details) {
  if (!errorEl) return alert(message);
  errorEl.style("display", "block");
  const hints = [];
  if (String(errorObj?.message || "").includes("TypeError: Failed to fetch")) {
    hints.push("Possible CORS/network issue. If running locally, use a proxy server.");
  }
  let extra = details ? `\n\nDetails:\n${details}` : "";
  errorEl.html(`${message}${hints.length ? `\n${hints.join(" ")}` : ""}${extra}`.replace(/\n/g, "<br>"));
}

function prepareCurve() {
  const sanitized = (storyData.points || [])
    .map((p) => ({
      // Clamp and coerce
      x: Math.max(0, Math.min(1, Number(p.x))),
      fortune: Math.max(-5, Math.min(5, Number(p.fortune))),
      event: String(p.event || ""),
      icon: String(p.icon || ""),
    }))
    .filter((p) => !Number.isNaN(p.x) && !Number.isNaN(p.fortune));

  // Ensure time-order by x
  sanitized.sort((a, b) => a.x - b.x);

  // Project to canvas space
  curvePoints = sanitized.map((p) => ({
    x: map(p.x, 0, 1, MARGIN_LEFT + 20, width - (MARGIN_RIGHT + 20)),
    y: map(p.fortune, -5, 5, height - MARGIN_BOTTOM, MARGIN_TOP),
    event: p.event,
    icon: p.icon,
  }));
  hoveredIdx = -1;
}

function draw() {
  background(247, 247, 251); // light background
  if (!storyData) {
    fill(60);
    textAlign(CENTER);
    text("Enter a story name and click Generate", width / 2, height / 2);
    return;
  }

  // Draw axes
  stroke(15, 23, 42, 180);
  line(MARGIN_LEFT, height - MARGIN_BOTTOM, width - MARGIN_RIGHT, height - MARGIN_BOTTOM); // X axis
  line(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT, height - MARGIN_BOTTOM); // Y axis

  // Axis ticks and helper grid
  stroke(2, 6, 23, 40);
  // Y grid for fortune levels -5, 0, 5
  const yNeg = map(-5, -5, 5, height - MARGIN_BOTTOM, MARGIN_TOP);
  const yZero = map(0, -5, 5, height - MARGIN_BOTTOM, MARGIN_TOP);
  const yPos = map(5, -5, 5, height - MARGIN_BOTTOM, MARGIN_TOP);
  line(MARGIN_LEFT, yZero, width - MARGIN_RIGHT, yZero);
  // X grid for start/middle/end
  const xStart = map(0, 0, 1, MARGIN_LEFT + 20, width - (MARGIN_RIGHT + 20));
  const xMid = map(0.5, 0, 1, MARGIN_LEFT + 20, width - (MARGIN_RIGHT + 20));
  const xEnd = map(1, 0, 1, MARGIN_LEFT + 20, width - (MARGIN_RIGHT + 20));
  line(xMid, MARGIN_TOP, xMid, height - MARGIN_BOTTOM);

  noFill();
  stroke(37, 99, 235); // blue accent
  strokeWeight(3);
  beginShape();
  const n = curvePoints.length;
  const maxIndex = Math.max(1, Math.ceil(n * animateProgress));
  const m = Math.min(maxIndex, n);
  if (m >= 1) {
    // Duplicate first point
    curveVertex(curvePoints[0].x, curvePoints[0].y);
    curveVertex(curvePoints[0].x, curvePoints[0].y);
    // Middle points up to m-1
    for (let i = 1; i < m - 1; i++) {
      const p = curvePoints[i];
      curveVertex(p.x, p.y);
    }
    // Include last available point and duplicate it
    const last = curvePoints[m - 1];
    curveVertex(last.x, last.y);
    curveVertex(last.x, last.y);
  }
  endShape();

  // Draw icons and labels
  textAlign(CENTER);
  for (let i = 0; i < curvePoints.length; i++) {
    const p = curvePoints[i];
    noStroke();
    // Node dot (clean minimal marker)
    fill(37, 99, 235);
    circle(p.x, p.y, 6);

    // Determine local slope for label offset to avoid overlap with line
    const prev = curvePoints[Math.max(0, i - 1)];
    const next = curvePoints[Math.min(curvePoints.length - 1, i + 1)];
    const slope = (next.y - prev.y) / Math.max(1, (next.x - prev.x));
    const labelOffsetY = slope >= 0 ? -32 : 36; // above if rising, below if falling

    // Label
    textSize(12);
    fill(31, 41, 55);
    let labelY = p.y + labelOffsetY + (labelOffsetY > 0 ? 12 : -12);
    labelY = constrain(labelY, MARGIN_TOP + 16, height - MARGIN_BOTTOM - 16);
    const labelX = constrain(p.x, MARGIN_LEFT + 40, width - MARGIN_RIGHT - 40);
    const padX = 8, padY = 5;
    const tw = textWidth(p.event) + padX * 2;
    const th = 18 + padY * 2;
    const tx = labelX - tw / 2;
    const ty = labelY - th / 2;
    // pill background (soft light)
    noStroke();
    fill(255, 255, 255, 230);
    rect(tx, ty, tw, th, 10);
    // border
    stroke(2, 6, 23, 40);
    strokeWeight(1);
    noFill();
    rect(tx, ty, tw, th, 10);
    noStroke();
    // text
    fill(31, 41, 55);
    textAlign(CENTER, CENTER);
    text(p.event, labelX, labelY);

    // Hover detection
    const d = dist(mouseX, mouseY, p.x, p.y);
    if (d < 18) {
      hoveredIdx = i;
    }
  }

  fill(15, 23, 42);
  textSize(20);
  textAlign(LEFT);
  text(`Character: ${storyData.character}`, 100, 50);

  // Axis labels
  textAlign(CENTER);
  textSize(12);
  // X axis: story progression
  fill(71, 85, 105);
  text("Start", xStart, height - (MARGIN_BOTTOM - 20));
  text("Middle", xMid, height - (MARGIN_BOTTOM - 20));
  text("End", xEnd, height - (MARGIN_BOTTOM - 20));

  // Y axis: fortune
  textAlign(RIGHT);
  text("🙂 Good fortune", MARGIN_LEFT - 12, yPos - 10);
  textAlign(RIGHT);
  text("🙁 Ill fortune", MARGIN_LEFT - 12, yNeg + 20);

  // Tooltip
  if (hoveredIdx >= 0) {
    const p = curvePoints[hoveredIdx];
    const pad = 8;
    const tw = textWidth(p.event) + pad * 2;
    const th = 26;
    const tx = constrain(p.x - tw / 2, 90, width - tw - 90);
    const ty = p.y - 48;
    noStroke();
    fill(255, 255, 255, 240);
    rect(tx, ty, tw, th, 6);
    stroke(2,6,23,50);
    strokeWeight(1);
    noFill();
    rect(tx, ty, tw, th, 6);
    noStroke();
    fill(31,41,55);
    textAlign(LEFT, CENTER);
    text(p.event, tx + pad, ty + th / 2);
  }

  // Animate curve drawing
  if (animateProgress < 1) {
    animateProgress = Math.min(1, animateProgress + 0.02);
    if (animateProgress >= 1) {
      noLoop();
    }
  }
}

function startAnimation() {
  animateProgress = 0;
  loop();
}

function windowResized() {
  const container = document.getElementById('canvas-container');
  if (!container) return;
  const bounds = container.getBoundingClientRect();
  const w = Math.max(600, Math.min(980 - 32, bounds.width));
  const h = Math.round(w * 0.5);
  resizeCanvas(w, h);
  redraw();
}

function mouseMoved() {
  if (!storyData) return;
  redraw();
}

// (Removed duplicate draw definition)
