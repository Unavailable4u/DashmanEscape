// Dashman Escape - native Windows version (WinBGIm).
//
// Escape through the right-hand gate before the stickmen catch you.
//   Move : W A S D / arrow keys
//   Dash : left-click (dashes towards the cursor, 3 dashes then a 10 s cooldown)
//   Pause: P      Quit: Esc
//
// The browser version in docs/index.html follows the same rules.

#include <graphics.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <chrono>
#include <deque>
#include <string>
#include <vector>

using namespace std;

// ---------------------------------------------------------------------------
// Tuning (all speeds are "pixels per tick", the simulation runs at 60 ticks/s)
// ---------------------------------------------------------------------------
static const int    DEFAULT_WIDTH   = 1530;
static const int    DEFAULT_HEIGHT  = 790;
static const double TICK            = 1.0 / 60.0;

static const float  PLAYER_SPEED    = 3.5f;
static const float  ENEMY_SPEED     = 2.5f;
static const float  DASH_SPEED      = 16.0f;
static const float  DASH_LENGTH     = 200.0f;
static const int    MAX_DASHES      = 3;
static const double COOLDOWN_LIMIT  = 10.0;

static const int    ENEMY_COUNT     = 6;
static const double SPAWN_INTERVAL  = 2.0;   // enemy i appears after i * 2 s
static const float  CATCH_RADIUS    = 35.0f;
static const float  ENEMY_SPACING   = 30.0f; // enemies push each other apart

static const double GATE_CYCLE      = 8.0;   // gate is open for the last 3 s
static const double GATE_OPEN_AT    = 5.0;   // of every 8 s cycle
static const float  GATE_HALF_H     = 60.0f;

static const float  ENTRY_X         = 60.0f; // player walks in from the left
static const float  WALL_MARGIN     = 40.0f;
static const float  FLOOR_MARGIN    = 50.0f;

static const int    MAX_TRAIL       = 5;

// ---------------------------------------------------------------------------
// State (WIDTH/HEIGHT are fitted to the screen at start-up)
// ---------------------------------------------------------------------------
static int WIDTH  = DEFAULT_WIDTH;
static int HEIGHT = DEFAULT_HEIGHT;

struct Enemy { float x, y; bool active; };
struct Pos   { int x, y; };

static float  playerX, playerY;
static bool   entering;          // walking in from off-screen, no control yet
static bool   isDashing;
static float  dashDX, dashDY, dashLeft;
static int    dashCount;
static bool   isCooldown;
static double cooldownLeft;
static double gameTime;          // seconds of un-paused play
static bool   gateOpen;
static bool   caught, escaped;

static vector<Enemy> enemies;
static deque<Pos>    trail;

static double bestTime = -1.0;   // best escape time this session

static const string TITLE = "Dashman Escape";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

// Only react to the keyboard while *our* window is in front. GetAsyncKeyState
// is global, so without this, typing in another program moved the player.
static bool windowFocused() {
    DWORD pid = 0;
    HWND fg = GetForegroundWindow();
    if (!fg) return false;
    GetWindowThreadProcessId(fg, &pid);
    return pid == GetCurrentProcessId();
}

static bool keyDown(int vk) { return windowFocused() && (GetAsyncKeyState(vk) & 0x8000) != 0; }

// Edge detector so a single key press is only reported once.
static bool keyPressed(int vk) {
    static bool prev[256] = {false};
    bool now = keyDown(vk);
    bool fired = now && !prev[vk & 0xFF];
    prev[vk & 0xFF] = now;
    return fired;
}

// The BGI library queues *every* click. Anything left in the queue would
// become a "ghost dash" or accidentally press a menu button, so drain it.
static void flushClicks() {
    while (ismouseclick(WM_LBUTTONDOWN)) clearmouseclick(WM_LBUTTONDOWN);
}

static bool popClick(int &mx, int &my) {
    if (!ismouseclick(WM_LBUTTONDOWN)) return false;
    getmouseclick(WM_LBUTTONDOWN, mx, my);
    return true;
}

static bool inRect(int mx, int my, int x, int y, int w, int h) {
    return mx >= x && mx <= x + w && my >= y && my <= y + h;
}

// Shrink the window so it always fits on the user's screen.
static void fitToScreen() {
    RECT wa;
    if (SystemParametersInfo(SPI_GETWORKAREA, 0, &wa, 0)) {
        int maxW = (wa.right - wa.left) - 20;
        int maxH = (wa.bottom - wa.top) - 60;   // title bar + borders
        if (WIDTH  > maxW) WIDTH  = maxW;
        if (HEIGHT > maxH) HEIGHT = maxH;
        if (WIDTH  < 800)  WIDTH  = 800;
        if (HEIGHT < 500)  HEIGHT = 500;
    }
}

static double gatePhaseSeconds(bool &open) {
    double t = fmod(gameTime, GATE_CYCLE);
    open = t >= GATE_OPEN_AT;
    return open ? GATE_CYCLE - t : GATE_OPEN_AT - t;   // seconds until it flips
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------
static void resetGameState() {
    playerX = -50;
    playerY = HEIGHT / 2;
    entering = true;
    isDashing = false;
    dashLeft = 0;
    dashCount = MAX_DASHES;
    isCooldown = false;
    cooldownLeft = 0;
    gameTime = 0;
    gateOpen = false;
    caught = escaped = false;
    trail.clear();

    enemies.clear();
    for (int i = 0; i < ENEMY_COUNT; i++) {
        Enemy e;
        e.x = (float)(WIDTH - 20);
        e.y = (float)(rand() % (HEIGHT - 100) + 50);
        e.active = false;
        enemies.push_back(e);
    }
}

static void startDash(int mx, int my) {
    float dx = mx - playerX, dy = my - playerY;
    float dist = sqrtf(dx * dx + dy * dy);
    if (dist < 1.0f) return;
    isDashing = true;
    dashLeft = DASH_LENGTH;
    dashDX = dx / dist;
    dashDY = dy / dist;
    if (--dashCount <= 0) { isCooldown = true; cooldownLeft = COOLDOWN_LIMIT; }
}

// Keeps the player inside the arena. The closed gate is a solid wall.
static void clampPlayer() {
    float maxX = WIDTH - WALL_MARGIN;
    bool atGate = fabsf(playerY - HEIGHT / 2) < GATE_HALF_H;
    if (gateOpen && atGate) maxX = WIDTH - WALL_MARGIN + 10;   // lets you through
    playerX = clampf(playerX, WALL_MARGIN, maxX);
    playerY = clampf(playerY, WALL_MARGIN, HEIGHT - FLOOR_MARGIN);
}

static void tickGame() {
    gameTime += TICK;
    gatePhaseSeconds(gateOpen);

    if (isCooldown) {
        cooldownLeft -= TICK;
        if (cooldownLeft <= 0) { isCooldown = false; dashCount = MAX_DASHES; }
    }

    trail.push_front({ (int)playerX, (int)playerY });
    if ((int)trail.size() > MAX_TRAIL) trail.pop_back();

    // Intro walk-in. Kept separate from the arena bounds so dashing to the
    // left wall can no longer hand control back to this "auto-walk".
    if (entering) {
        playerX += PLAYER_SPEED;
        if (playerX >= ENTRY_X) entering = false;
    } else if (isDashing) {
        playerX += dashDX * DASH_SPEED;
        playerY += dashDY * DASH_SPEED;
        dashLeft -= DASH_SPEED;
        if (dashLeft <= 0) isDashing = false;
        clampPlayer();
    } else {
        float mx = 0, my = 0;
        if (keyDown('W') || keyDown(VK_UP))    my -= 1;
        if (keyDown('S') || keyDown(VK_DOWN))  my += 1;
        if (keyDown('A') || keyDown(VK_LEFT))  mx -= 1;
        if (keyDown('D') || keyDown(VK_RIGHT)) mx += 1;
        if (mx != 0 && my != 0) { mx *= 0.70710678f; my *= 0.70710678f; }  // no faster diagonals
        playerX += mx * PLAYER_SPEED;
        playerY += my * PLAYER_SPEED;
        clampPlayer();
    }

    for (int i = 0; i < ENEMY_COUNT; i++) {
        if (!enemies[i].active && gameTime > i * SPAWN_INTERVAL) {
            enemies[i].active = true;
            enemies[i].x = (float)(WIDTH - 20);
        }
    }

    for (size_t i = 0; i < enemies.size(); i++) {
        Enemy &e = enemies[i];
        if (!e.active) continue;
        float dx = playerX - e.x, dy = playerY - e.y;
        float dist = sqrtf(dx * dx + dy * dy);
        if (dist > 0) { e.x += dx / dist * ENEMY_SPEED; e.y += dy / dist * ENEMY_SPEED; }

        // Stop the chasers collapsing onto a single point.
        for (size_t j = 0; j < i; j++) {
            Enemy &o = enemies[j];
            if (!o.active) continue;
            float sx = e.x - o.x, sy = e.y - o.y;
            float sd = sqrtf(sx * sx + sy * sy);
            if (sd < ENEMY_SPACING) {
                if (sd < 0.01f) { sx = cosf((float)i); sy = sinf((float)i); sd = 0; }  // exactly stacked
                else            { sx /= sd; sy /= sd; }
                float push = (ENEMY_SPACING - sd) * 0.5f;
                e.x += sx * push;  e.y += sy * push;
                o.x -= sx * push;  o.y -= sy * push;
            }
        }

        if (!entering && dist < CATCH_RADIUS) caught = true;
    }

    if (!entering && gateOpen && playerX > WIDTH - WALL_MARGIN &&
        fabsf(playerY - HEIGHT / 2) < GATE_HALF_H)
        escaped = true;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------
static void drawMultilineText(int x, int y, const string &text) {
    int curY = y;
    string line;
    for (size_t i = 0; i < text.size(); i++) {
        if (text[i] == '\n') {
            outtextxy(x, curY, (char *)line.c_str());
            curY += 35;
            line.clear();
        } else line += text[i];
    }
    outtextxy(x, curY, (char *)line.c_str());
}

static void drawStickman(int x, int y, int color, int thickness = 3) {
    if (x < -20 || x > WIDTH + 20) return;
    setcolor(color); setlinestyle(SOLID_LINE, 0, thickness);
    circle(x, y - 25, 10); line(x, y - 15, x, y + 15);
    line(x, y - 10, x - 18, y + 8); line(x, y - 10, x + 18, y + 8);
    line(x, y + 15, x - 12, y + 35); line(x, y + 15, x + 12, y + 35);
    setlinestyle(SOLID_LINE, 0, 1);
}

static void drawDashUI() {
    int uiX = WIDTH - 80, uiY = HEIGHT - 80, radius = 35;
    setcolor(RED); setlinestyle(SOLID_LINE, 0, 3);
    setfillstyle(SOLID_FILL, CYAN);
    fillellipse(uiX, uiY, radius, radius);      // was circle() + floodfill() every frame

    setbkcolor(CYAN);
    if (!isCooldown) {
        setcolor(BLUE); setlinestyle(SOLID_LINE, 0, 4);
        line(uiX - 15, uiY, uiX + 15, uiY);
        line(uiX + 5, uiY - 10, uiX + 15, uiY);
        line(uiX + 5, uiY + 10, uiX + 15, uiY);
        setcolor(BLACK); settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 2);
        char s[16]; sprintf(s, "%d", dashCount); outtextxy(uiX + 18, uiY + 12, s);
    } else {
        int left = (int)ceil(cooldownLeft);
        if (left > 0) {
            setcolor(RED); settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 4);
            char s[16]; sprintf(s, "%d", left); outtextxy(uiX - 10, uiY - 15, s);
        }
    }
    setbkcolor(LIGHTGRAY);                       // do not leak CYAN into other text
    setlinestyle(SOLID_LINE, 0, 1);
}

static void drawHUD() {
    char buf[96];
    setcolor(BLACK); settextstyle(DEFAULT_FONT, HORIZ_DIR, 2);
    sprintf(buf, "Time %.1fs", gameTime);
    outtextxy(40, 15, buf);
    if (bestTime > 0) { sprintf(buf, "Best %.1fs", bestTime); outtextxy(40, 40, buf); }

    bool open; double secs = gatePhaseSeconds(open);
    sprintf(buf, open ? "Gate closes in %.1fs" : "Gate opens in %.1fs", secs);
    setcolor(open ? GREEN : RED);
    outtextxy(WIDTH / 2 - 130, 15, buf);
}

static void renderGame() {
    setbkcolor(LIGHTGRAY); cleardevice();

    setcolor(BLACK); setfillstyle(SOLID_FILL, DARKGRAY); bar(0, 0, 20, HEIGHT);
    if (gateOpen) {
        // Walls above and below the opening, so the gap is obvious.
        setcolor(RED); setfillstyle(SOLID_FILL, RED);
        bar(WIDTH - 20, 0, WIDTH, HEIGHT / 2 - (int)GATE_HALF_H);
        bar(WIDTH - 20, HEIGHT / 2 + (int)GATE_HALF_H, WIDTH, HEIGHT);
        setcolor(GREEN); setlinestyle(SOLID_LINE, 0, 3);
        rectangle(WIDTH - 20, HEIGHT / 2 - (int)GATE_HALF_H, WIDTH, HEIGHT / 2 + (int)GATE_HALF_H);
        setlinestyle(SOLID_LINE, 0, 1);
        settextstyle(DEFAULT_FONT, HORIZ_DIR, 2);
        outtextxy(WIDTH - 200, HEIGHT / 2 - 90, (char *)"GATE OPEN!");
    } else {
        setcolor(RED); setfillstyle(SOLID_FILL, RED);
        bar(WIDTH - 20, 0, WIDTH, HEIGHT);
    }

    if (isDashing) for (size_t i = 0; i < trail.size(); i++) drawStickman(trail[i].x, trail[i].y, BLUE, 1);
    drawStickman((int)playerX, (int)playerY, GREEN);
    for (size_t i = 0; i < enemies.size(); i++)
        if (enemies[i].active) drawStickman((int)enemies[i].x, (int)enemies[i].y, BLACK);
    drawHUD();
    drawDashUI();
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------
static void runIntroScreen() {
    int page = 0;
    int textX = (WIDTH / 2) - 100;
    int sec1InitialY = HEIGHT / 2;
    int sec1FinalY = 100;

    setbkcolor(BLACK);
    settextstyle(TRIPLEX_FONT, HORIZ_DIR, 3);
    flushClicks();

    for (size_t i = 0; i <= TITLE.length(); ++i) {
        setactivepage(page);
        cleardevice();
        setcolor(GREEN);
        drawMultilineText(textX, sec1InitialY, TITLE.substr(0, i));
        setvisualpage(page);
        page = 1 - page;
        delay(50);
        if (keyDown(VK_ESCAPE)) exit(0);
    }
    delay(600);

    int btnW = 200, btnH = 60;
    int btnX = WIDTH / 2 - btnW / 2;
    int btnY = HEIGHT - 150;
    flushClicks();

    for (;;) {
        setactivepage(page);
        cleardevice();
        setcolor(GREEN);
        settextstyle(TRIPLEX_FONT, HORIZ_DIR, 3);
        drawMultilineText(textX, sec1FinalY, TITLE);
        rectangle(btnX, btnY, btnX + btnW, btnY + btnH);
        outtextxy(btnX + 25, btnY + 15, (char *)"START GAME");

        setcolor(DARKGRAY); settextstyle(DEFAULT_FONT, HORIZ_DIR, 1);
        outtextxy(WIDTH / 2 - 250, HEIGHT / 2 - 40, (char *)"Reach the right-hand gate while it is OPEN. Don't get caught.");
        outtextxy(WIDTH / 2 - 250, HEIGHT / 2 - 10, (char *)"Move: W A S D / arrows     Dash: left-click toward the cursor");
        outtextxy(WIDTH / 2 - 250, HEIGHT / 2 + 20, (char *)"3 dashes, then a 10 s cooldown.     P = pause     Esc = quit");
        setvisualpage(page);
        page = 1 - page;

        int mx, my;
        while (popClick(mx, my))
            if (inRect(mx, my, btnX, btnY, btnW, btnH)) { flushClicks(); return; }
        if (keyPressed(VK_RETURN) || keyPressed(VK_SPACE)) { flushClicks(); return; }
        if (keyDown(VK_ESCAPE)) exit(0);
        delay(30);
    }
}

// Returns true to play again, false to quit.
static bool showEndMenu(bool won) {
    setactivepage(0);
    setvisualpage(0);
    setbkcolor(BLACK);
    cleardevice();

    char buf[96];
    settextstyle(TRIPLEX_FONT, HORIZ_DIR, 5);
    if (won) { setcolor(GREEN); outtextxy(WIDTH / 2 - 250, 200, (char *)"ESCAPE SUCCESS!"); }
    else     { setcolor(RED);   outtextxy(WIDTH / 2 - 250, 200, (char *)"YOU WERE CAUGHT!"); }

    setcolor(WHITE); settextstyle(DEFAULT_FONT, HORIZ_DIR, 2);
    sprintf(buf, "Time: %.1fs", gameTime);
    outtextxy(WIDTH / 2 - 250, 300, buf);
    if (bestTime > 0) { sprintf(buf, "Best escape this session: %.1fs", bestTime); outtextxy(WIDTH / 2 - 250, 330, buf); }

    int btnW = 200, btnH = 60;
    int restX = WIDTH / 2 - 250, restY = 400;
    int quitX = WIDTH / 2 + 50,  quitY = 400;
    setcolor(WHITE);
    rectangle(restX, restY, restX + btnW, restY + btnH);
    rectangle(quitX, quitY, quitX + btnW, quitY + btnH);
    settextstyle(TRIPLEX_FONT, HORIZ_DIR, 3);
    outtextxy(restX + 40, restY + 15, (char *)"RESTART");
    outtextxy(quitX + 65, quitY + 15, (char *)"QUIT");
    settextstyle(DEFAULT_FONT, HORIZ_DIR, 1);
    outtextxy(restX, restY + 80, (char *)"R / Enter = restart      Q / Esc = quit");

    delay(300);          // ignore the key/click that ended the round
    flushClicks();
    for (;;) {
        int mx, my;
        while (popClick(mx, my)) {
            if (inRect(mx, my, restX, restY, btnW, btnH)) return true;
            if (inRect(mx, my, quitX, quitY, btnW, btnH)) return false;
        }
        if (keyPressed('R') || keyPressed(VK_RETURN)) return true;
        if (keyPressed('Q') || keyPressed(VK_ESCAPE)) return false;
        delay(30);
    }
}

// One round. Returns false if the player quit with Esc.
static bool playRound() {
    resetGameState();
    flushClicks();

    int page = 0;
    bool paused = false;
    typedef std::chrono::steady_clock Clock;
    Clock::time_point last = Clock::now();
    double acc = 0;

    while (!caught && !escaped) {
        Clock::time_point now = Clock::now();
        double frame = std::chrono::duration<double>(now - last).count();
        last = now;
        if (frame > 0.1) frame = 0.1;              // e.g. after dragging the window

        if (keyPressed('P')) paused = !paused;
        if (!windowFocused()) paused = true;       // auto-pause when you alt-tab
        if (keyPressed(VK_ESCAPE)) return false;

        // Always drain the click queue; only the first click of a frame may
        // start a dash, and only when a dash is actually available.
        int mx, my, cx = 0, cy = 0;
        bool haveClick = false;
        while (popClick(mx, my))
            if (!haveClick) { cx = mx; cy = my; haveClick = true; }

        if (!paused) {
            if (haveClick && !entering && !isDashing && !isCooldown) startDash(cx, cy);
            acc += frame;
            while (acc >= TICK && !caught && !escaped) { tickGame(); acc -= TICK; }
        } else acc = 0;

        setactivepage(page);
        renderGame();
        if (paused) {
            setcolor(BLACK); settextstyle(TRIPLEX_FONT, HORIZ_DIR, 5);
            outtextxy(WIDTH / 2 - 120, HEIGHT / 2 - 40, (char *)"PAUSED");
            settextstyle(DEFAULT_FONT, HORIZ_DIR, 2);
            outtextxy(WIDTH / 2 - 130, HEIGHT / 2 + 20, (char *)"Press P to continue");
        }
        setvisualpage(page);
        page = 1 - page;
        delay(8);
    }

    if (escaped && (bestTime < 0 || gameTime < bestTime)) bestTime = gameTime;
    return true;
}

int main() {
    fitToScreen();
    initwindow(WIDTH, HEIGHT, TITLE.c_str());
    srand((unsigned)time(0));
    runIntroScreen();

    for (;;) {
        if (!playRound()) break;
        if (!showEndMenu(escaped)) break;
    }

    closegraph();
    return 0;
}
