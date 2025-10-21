let storyInput, generateBtn;
let storyData = null;
let curvePoints = [];
let icons = [];
let llmQuestionEl, characterChoicesEl, errorEl;
let saveBtn;
let animateProgress = 0; // 0..1
let hoveredIdx = -1;
let controlsEl, analysisVisualEl, analysisTextEl, characterLoadingVisualEl;

// Multi-character support
let allCharacterArcs = []; // Store all character arcs
let currentStoryName = "";
let characterColors = [
  [37, 99, 235],   // Blue
  [220, 38, 127],  // Pink
  [34, 197, 94],   // Green
  [245, 158, 11],  // Orange
  [139, 92, 246],  // Purple
  [239, 68, 68]    // Red
];
let characterButtons = []; // Store button references for toggling

// Animation variables for empty state
let waveTime = 0;

// Layout margins
const MARGIN_LEFT = 110;
const MARGIN_RIGHT = 110;
const MARGIN_TOP = 90;
const MARGIN_BOTTOM = 140;

function setup() {
  let cnv = createCanvas(800, 400);
  cnv.parent("canvas-container");
  storyInput = select("#storyInput");
  generateBtn = select("#generateBtn");
  llmQuestionEl = select("#llm-question");
  characterChoicesEl = select("#character-choices");
  errorEl = select("#error");
  saveBtn = select("#saveBtn");
  controlsEl = select(".controls");
  analysisVisualEl = select("#analysis-visual");
  analysisTextEl = select("#analysis-text");
  characterLoadingVisualEl = select("#character-loading-visual");
  generateBtn.mousePressed(startTwoStepFlow);
  if (saveBtn) saveBtn.mousePressed(() => saveCanvas('story-arc', 'png'));
  textFont("Helvetica");
  loop(); // Start with animation loop for waves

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

function showAnalysisState() {
  // Hide controls and show analysis visual
  if (controlsEl) controlsEl.style("display", "none");
  if (analysisVisualEl) analysisVisualEl.style("display", "block");
  if (llmQuestionEl) llmQuestionEl.style("display", "none");
  if (characterChoicesEl) characterChoicesEl.style("display", "none");
}

function showCharacterSelectionState() {
  // Hide analysis visual and show character selection
  if (analysisVisualEl) analysisVisualEl.style("display", "none");
  if (characterLoadingVisualEl) characterLoadingVisualEl.style("display", "none");
  if (llmQuestionEl) llmQuestionEl.style("display", "block");
  if (characterChoicesEl) characterChoicesEl.style("display", "flex");
}

function showCharacterLoadingState() {
  // Hide character selection and show character loading
  if (llmQuestionEl) llmQuestionEl.style("display", "none");
  if (characterChoicesEl) characterChoicesEl.style("display", "none");
  if (characterLoadingVisualEl) characterLoadingVisualEl.style("display", "block");
}

function resetToInitialState() {
  // Show controls and hide everything else
  if (controlsEl) controlsEl.style("display", "grid");
  if (analysisVisualEl) analysisVisualEl.style("display", "none");
  if (characterLoadingVisualEl) characterLoadingVisualEl.style("display", "none");
  if (llmQuestionEl) llmQuestionEl.style("display", "none");
  if (characterChoicesEl) characterChoicesEl.style("display", "none");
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

function resetAllArcs() {
  allCharacterArcs = [];
  characterButtons = [];
  currentStoryName = "";
  resetToInitialState();
  redraw();
}

async function startTwoStepFlow() {
  const storyName = storyInput.value().trim();
  if (!storyName) return alert("Please enter a story name!");
  
  // If it's a new story, reset all arcs
  if (storyName !== currentStoryName) {
    resetAllArcs();
    currentStoryName = storyName;
  }
  
  resetState();
  
  // Show analysis state immediately
  showAnalysisState();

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

    // Show character selection state
    showCharacterSelectionState();
    
    if (llmQuestionEl) llmQuestionEl.html(step1.question || "Choose a character:");
    if (characterChoicesEl) {
      characterChoicesEl.html("");
      const list = (step1.characters || []).slice(0, 6);
      characterButtons = []; // Reset buttons array
      list.forEach((c, idx) => {
        const btn = createButton(c.name);
        btn.parent(characterChoicesEl);
        btn.mousePressed(() => toggleCharacterArc(storyName, c.name, btn));
        btn.style("background", "#ffffff");
        btn.style("color", "#0f172a");
        btn.style("borderRadius", "10px");
        btn.style("padding", "8px 10px");
        btn.style("border", "1px solid rgba(2,6,23,0.12)");
        btn.style("cursor", "pointer");
        btn.style("opacity", "0.6"); // Start as inactive
        characterButtons.push({ name: c.name, button: btn, active: false });
      });
    }
  } catch (e) {
    console.error(e);
    showError("Error getting character options.", e, e?.responseData);
    // Reset to initial state on error
    resetToInitialState();
  } finally {
    setLoading(false);
  }
}

async function toggleCharacterArc(storyName, characterName, button) {
  // Check if this character already has an arc
  const existingArc = allCharacterArcs.find(arc => arc.character === characterName);
  
  if (existingArc) {
    // Toggle visibility
    const buttonData = characterButtons.find(b => b.name === characterName);
    if (buttonData) {
      buttonData.active = !buttonData.active;
      updateButtonAppearance(buttonData);
    }
    redraw();
  } else {
    // Generate new arc
    await handleCharacterChoice(storyName, characterName);
  }
}

function updateButtonAppearance(buttonData) {
  const color = buttonData.active ? 
    allCharacterArcs.find(arc => arc.character === buttonData.name)?.color : 
    [148, 163, 184]; // Gray for inactive
  
  if (color) {
    buttonData.button.style("background", `rgb(${color[0]}, ${color[1]}, ${color[2]})`);
    buttonData.button.style("color", buttonData.active ? "#ffffff" : "#0f172a");
    buttonData.button.style("opacity", buttonData.active ? "1" : "0.6");
  }
}

async function handleCharacterChoice(storyName, characterName) {
  setLoading(true, "Drawing arc…");
  showCharacterLoadingState();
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
    
    // Store this character's arc
    const characterArc = {
      character: characterName,
      data: storyData,
      curvePoints: [],
      color: characterColors[allCharacterArcs.length % characterColors.length]
    };
    
    // Prepare curve points for this character
    prepareCurveForCharacter(characterArc);
    allCharacterArcs.push(characterArc);
    
    // Set current story data for display
    storyData = characterArc.data;
    curvePoints = characterArc.curvePoints;
    
    // Activate the button for this character
    const buttonData = characterButtons.find(b => b.name === characterName);
    if (buttonData) {
      buttonData.active = true;
      updateButtonAppearance(buttonData);
    }
    
    startAnimation();
  } catch (e) {
    console.error(e);
    showError("Error generating arc.", e, e?.responseData);
  } finally {
    setLoading(false);
    showCharacterSelectionState();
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

function prepareCurveForCharacter(characterArc) {
  const sanitized = (characterArc.data.points || [])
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
  characterArc.curvePoints = sanitized.map((p) => ({
    x: map(p.x, 0, 1, MARGIN_LEFT + 20, width - (MARGIN_RIGHT + 20)),
    y: map(p.fortune, -5, 5, height - MARGIN_BOTTOM, MARGIN_TOP),
    event: p.event,
    icon: p.icon,
  }));
}

function draw() {
  background(247, 247, 251); // light background
  if (allCharacterArcs.length === 0) {
    drawAnimatedWaves();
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

  // Draw all active character arcs
  for (let arcIndex = 0; arcIndex < allCharacterArcs.length; arcIndex++) {
    const characterArc = allCharacterArcs[arcIndex];
    const buttonData = characterButtons.find(b => b.name === characterArc.character);
    
    // Only draw if this character's arc is active
    if (!buttonData || !buttonData.active) continue;
    
    const points = characterArc.curvePoints;
    
    noFill();
    stroke(characterArc.color[0], characterArc.color[1], characterArc.color[2]);
    strokeWeight(3);
    beginShape();
    
    const n = points.length;
    const maxIndex = Math.max(1, Math.ceil(n * animateProgress));
    const m = Math.min(maxIndex, n);
    
    if (m >= 1) {
      // Duplicate first point
      curveVertex(points[0].x, points[0].y);
      curveVertex(points[0].x, points[0].y);
      // Middle points up to m-1
      for (let i = 1; i < m - 1; i++) {
        const p = points[i];
        curveVertex(p.x, p.y);
      }
      // Include last available point and duplicate it
      const last = points[m - 1];
      curveVertex(last.x, last.y);
      curveVertex(last.x, last.y);
    }
    endShape();
  }

  // Count active characters to determine if we should show labels
  const activeCharacters = allCharacterArcs.filter(arc => {
    const buttonData = characterButtons.find(b => b.name === arc.character);
    return buttonData && buttonData.active;
  });
  const showLabels = activeCharacters.length === 1; // Only show labels for single character

  // Draw icons and labels for all active characters
  textAlign(CENTER);
  for (let arcIndex = 0; arcIndex < allCharacterArcs.length; arcIndex++) {
    const characterArc = allCharacterArcs[arcIndex];
    const buttonData = characterButtons.find(b => b.name === characterArc.character);
    
    // Only draw if this character's arc is active
    if (!buttonData || !buttonData.active) continue;
    
    const points = characterArc.curvePoints;
    
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      noStroke();
      // Node dot (clean minimal marker)
      fill(characterArc.color[0], characterArc.color[1], characterArc.color[2]);
      circle(p.x, p.y, 6);

      // Only show labels if single character is active
      if (showLabels) {
        // Determine local slope for label offset to avoid overlap with line
        const prev = points[Math.max(0, i - 1)];
        const next = points[Math.min(points.length - 1, i + 1)];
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
      }

      // Hover detection (only for active characters)
      const d = dist(mouseX, mouseY, p.x, p.y);
      if (d < 18) {
        hoveredIdx = arcIndex * 1000 + i; // Unique ID for each point
      }
    }
  }

  // Story title (top left)
  fill(15, 23, 42);
  textSize(16);
  textAlign(LEFT);
  text(`Story: ${currentStoryName}`, MARGIN_LEFT, 30);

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

  // Character legend below x-axis
  const legendCharacters = allCharacterArcs.filter(arc => {
    const buttonData = characterButtons.find(b => b.name === arc.character);
    return buttonData && buttonData.active;
  });
  
  if (legendCharacters.length > 0) {
    const legendStartY = height - (MARGIN_BOTTOM - 50);
    const legendItemHeight = 20;
    const legendItemsPerRow = Math.floor((width - MARGIN_LEFT - MARGIN_RIGHT) / 150);
    const legendRowHeight = 25;
    
    textAlign(LEFT);
    textSize(12);
    fill(71, 85, 105);
    
    for (let i = 0; i < legendCharacters.length; i++) {
      const arc = legendCharacters[i];
      const row = Math.floor(i / legendItemsPerRow);
      const col = i % legendItemsPerRow;
      
      const x = MARGIN_LEFT + col * 150;
      const y = legendStartY + row * legendRowHeight;
      
      // Color square
      fill(arc.color[0], arc.color[1], arc.color[2]);
      rect(x, y - 8, 10, 10);
      
      // Character name
      fill(71, 85, 105);
      text(arc.character, x + 15, y);
    }
  }

  // Tooltip - find hovered point across all characters
  if (hoveredIdx >= 0) {
    let hoveredPoint = null;
    let hoveredCharacter = null;
    
    // Find which character's point is being hovered (only active characters)
    for (let arcIndex = 0; arcIndex < allCharacterArcs.length; arcIndex++) {
      const characterArc = allCharacterArcs[arcIndex];
      const buttonData = characterButtons.find(b => b.name === characterArc.character);
      
      // Only check hover for active characters
      if (buttonData && buttonData.active) {
        for (let i = 0; i < characterArc.curvePoints.length; i++) {
          const p = characterArc.curvePoints[i];
          const d = dist(mouseX, mouseY, p.x, p.y);
          if (d < 18) {
            hoveredPoint = p;
            hoveredCharacter = characterArc.character;
            break;
          }
        }
        if (hoveredPoint) break;
      }
    }
    
    if (hoveredPoint) {
      const pad = 12;
      const fullText = `${hoveredCharacter}: ${hoveredPoint.event}`;
      const tw = textWidth(fullText) + pad * 2;
      const th = 28;
      const tx = constrain(hoveredPoint.x - tw / 2, 90, width - tw - 90);
      const ty = hoveredPoint.y - 48;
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
      text(fullText, tx + pad, ty + th / 2);
    }
  }

  // Animate curve drawing
  if (animateProgress < 1) {
    animateProgress = Math.min(1, animateProgress + 0.02);
    if (animateProgress >= 1) {
      // Only stop loop if we have character arcs
      if (allCharacterArcs.length > 0) {
        noLoop();
      }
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

function drawAnimatedWaves() {
  background(255); // white background

  // Single wave with a nice blue color
  stroke(0, 120, 255);
  strokeWeight(3);
  noFill(); // Ensure no fill
  beginShape();
  for (let x = 0; x < width; x += 8) {
    // Single smooth sine wave
    let y =
      height / 2 +
      80 * sin((x * 0.008) + waveTime) +    // main wave
      20 * sin((x * 0.015) + waveTime * 0.8);   // subtle secondary wave for texture
    vertex(x, y);
  }
  endShape();

  // Traveling dot along the wave
  const dotX = (waveTime * 50) % (width + 100) - 50; // Dot travels across screen
  const dotY = height / 2 + 
    80 * sin((dotX * 0.008) + waveTime) + 
    20 * sin((dotX * 0.015) + waveTime * 0.8);
  
  // Only draw dot if it's within screen bounds
  if (dotX >= 0 && dotX <= width) {
    noStroke();
    fill(255, 80, 80); // Red dot for contrast
    circle(dotX, dotY, 8);
  }

  waveTime += 0.015; // slower motion for smoother waves
}

function mouseMoved() {
  if (allCharacterArcs.length === 0) return;
  hoveredIdx = -1; // Reset hover state
  redraw();
}

// (Removed duplicate draw definition)
