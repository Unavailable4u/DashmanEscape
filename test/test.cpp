


#include <graphics.h>
#include <math.h>
#include <vector>
#include <deque>
#include <time.h>
#include <stdio.h>
#include <string> 

using namespace std;

const int WIDTH = 1530;
const int HEIGHT = 790;

// --- Intro Text Content ---
const string section1Text = "Dashman Escape";

// --- Structures ---
struct Entity { float x, y, speed; bool active; };
struct Pos { int x, y; };

// --- Game Variables (Global for easy reset) ---
float playerX, playerY;
float playerSpeed = 3.5f; 
bool gameRunning, levelWon;
int dashCount;
bool isCooldown;
clock_t cooldownStartTime, startTime;
bool isDashing;
float dashX, dashY, dashDist;
const float dashSpeed = 16.0f;
const double COOLDOWN_LIMIT = 10.0;

vector<Entity> enemies; 
deque<Pos> blueTrail;
const int MAX_TRAIL_LENGTH = 5;
bool rightGateOpen = false;

// --- Reset Function to restart game state ---
void resetGameState() {
    playerX = -50;
    playerY = HEIGHT / 2;
    gameRunning = true;
    levelWon = false;
    dashCount = 3;
    isCooldown = false;
    isDashing = false;
    dashDist = 0;
    enemies.clear();
    blueTrail.clear();
    startTime = clock();
    
    // Setup 6 enemies
    for (int i = 0; i < 6; i++) {
        enemies.push_back({ (float)(WIDTH + 50), (float)(rand() % (HEIGHT - 100) + 50), 2.5f, false });
    }
}

// --- Intro Helper ---
void drawMultilineText(int x, int y, string text) {
    int curY = y;
    string line = "";
    for (char c : text) {
        if (c == '\n') {
            outtextxy(x, curY, (char*)line.c_str());
            curY += 35;
            line = "";
        } else {
            line += c;
        }
    }
    outtextxy(x, curY, (char*)line.c_str());
}

void runIntroScreen() {
    int page = 0;
    int textX = (WIDTH / 2) - 100;
    int sec1InitialY = HEIGHT / 2;
    int sec1FinalY = 100;

    setbkcolor(BLACK);
    settextstyle(TRIPLEX_FONT, HORIZ_DIR, 3);

    for (int i = 0; i <= section1Text.length(); ++i) {
        setactivepage(page);
        cleardevice();
        setcolor(GREEN);
        drawMultilineText(textX, sec1InitialY, section1Text.substr(0, i));
        setvisualpage(page);
        page = 1 - page;
        delay(50);
        if (GetAsyncKeyState(VK_ESCAPE)) exit(0);
    }
    delay(1000);

    bool waitingForStart = true;
    int btnW = 200, btnH = 60;
    int btnX = WIDTH / 2 - btnW / 2;
    int btnY = HEIGHT - 150;

    while (waitingForStart) {
        setactivepage(page);
        cleardevice();
        setcolor(GREEN);
        drawMultilineText(textX, sec1FinalY, section1Text);
        rectangle(btnX, btnY, btnX + btnW, btnY + btnH);
        settextstyle(TRIPLEX_FONT, HORIZ_DIR, 3);
        outtextxy(btnX + 25, btnY + 15, (char*)"START GAME");

        if (ismouseclick(WM_LBUTTONDOWN)) {
            int mx, my;
            getmouseclick(WM_LBUTTONDOWN, mx, my);
            if (mx >= btnX && mx <= btnX + btnW && my >= btnY && my <= btnY + btnH) {
                waitingForStart = false;
            }
        }
        setvisualpage(page);
        page = 1 - page;
        delay(50);
    }
    setbkcolor(LIGHTGRAY);
}

// --- Game Functions ---
void drawDashUI() {
    int uiX = WIDTH - 80, uiY = HEIGHT - 80, radius = 35;
    setcolor(RED); setlinestyle(SOLID_LINE, 0, 3); circle(uiX, uiY, radius);
    setfillstyle(SOLID_FILL, CYAN); floodfill(uiX, uiY, RED);

    if (!isCooldown) {
        setcolor(BLUE); setlinestyle(SOLID_LINE, 0, 4);
        line(uiX - 15, uiY, uiX + 15, uiY); line(uiX + 5, uiY - 10, uiX + 15, uiY); line(uiX + 5, uiY + 10, uiX + 15, uiY); 
        setcolor(BLACK); setbkcolor(CYAN); settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 2);
        char countStr[5]; sprintf(countStr, "%d", dashCount); outtextxy(uiX + 18, uiY + 12, countStr);
    } else {
        double cdElapsed = (double)(clock() - cooldownStartTime) / CLOCKS_PER_SEC;
        int secondsLeft = (int)ceil(COOLDOWN_LIMIT - cdElapsed);
        if (secondsLeft > 0) {
            setcolor(RED); setbkcolor(CYAN); settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 4);
            char timerStr[5]; sprintf(timerStr, "%d", secondsLeft); outtextxy(uiX - 10, uiY - 15, timerStr);
        }
    }
    setlinestyle(SOLID_LINE, 0, 1);
}

void drawStickman(int x, int y, int color, int thickness = 3) {
    if (x < -20 || x > WIDTH + 20) return;
    setcolor(color); setlinestyle(SOLID_LINE, 0, thickness);
    circle(x, y - 25, 10); line(x, y - 15, x, y + 15);
    line(x, y - 10, x - 18, y + 8); line(x, y - 10, x + 18, y + 8);
    line(x, y + 15, x - 12, y + 35); line(x, y + 15, x + 12, y + 35);
    setlinestyle(SOLID_LINE, 0, 1);
}

void updateVFX() {
    // Only Blue Trail logic remains
    blueTrail.push_front({(int)playerX, (int)playerY});
    if (blueTrail.size() > MAX_TRAIL_LENGTH) blueTrail.pop_back();
    if(isDashing) for (auto p : blueTrail) drawStickman(p.x, p.y, BLUE, 1);
}

// --- End Screen with Buttons ---
bool showEndMenu(bool won) {
    setactivepage(0);
    setvisualpage(0);
    setbkcolor(BLACK);
    cleardevice();

    settextstyle(TRIPLEX_FONT, HORIZ_DIR, 5);
    if (won) { setcolor(GREEN); outtextxy(WIDTH / 2 - 250, 200, (char*)"ESCAPE SUCCESS!"); }
    else { setcolor(RED); outtextxy(WIDTH / 2 - 250, 200, (char*)"YOU WERE CAUGHT!"); }

    // Buttons
    int btnW = 200, btnH = 60;
    int restX = WIDTH / 2 - 250, restY = 400;
    int quitX = WIDTH / 2 + 50, quitY = 400;

    while (true) {
        // Restart Button
        setcolor(WHITE); rectangle(restX, restY, restX + btnW, restY + btnH);
        settextstyle(TRIPLEX_FONT, HORIZ_DIR, 3); outtextxy(restX + 40, restY + 15, (char*)"RESTART");

        // Quit Button
        rectangle(quitX, quitY, quitX + btnW, quitY + btnH);
        outtextxy(quitX + 65, quitY + 15, (char*)"QUIT");

        if (ismouseclick(WM_LBUTTONDOWN)) {
            int mx, my;
            getmouseclick(WM_LBUTTONDOWN, mx, my);
            if (mx >= restX && mx <= restX + btnW && my >= restY && my <= restY + btnH) return true; // Restart
            if (mx >= quitX && mx <= quitX + btnW && my >= quitY && my <= quitY + btnH) return false; // Quit
        }
        delay(100);
    }
}

int main() {
    initwindow(WIDTH, HEIGHT, "Dashman Escape");
    runIntroScreen();
    srand(time(0));

    while (true) {
        resetGameState();
        int page = 0;

        while (gameRunning && !levelWon) {
            setactivepage(page); setvisualpage(1 - page);
            setbkcolor(LIGHTGRAY); cleardevice();

            double elapsed = (double)(clock() - startTime) / CLOCKS_PER_SEC;
            rightGateOpen = ((int)elapsed % 8 >= 5);

            if (isCooldown) {
                double cdElapsed = (double)(clock() - cooldownStartTime) / CLOCKS_PER_SEC;
                if (cdElapsed >= COOLDOWN_LIMIT) { isCooldown = false; dashCount = 3; }
            }

            if (playerX < 60) playerX += playerSpeed; 
            for (int i = 0; i < 6; i++) if (!enemies[i].active && elapsed > (i * 2.0)) { enemies[i].active = true; enemies[i].x = WIDTH - 20; }

            setcolor(BLACK); setfillstyle(SOLID_FILL, DARKGRAY); bar(0, 0, 20, HEIGHT); 
            if (rightGateOpen) { setcolor(GREEN); rectangle(WIDTH - 20, HEIGHT / 2 - 60, WIDTH, HEIGHT / 2 + 60); settextstyle(DEFAULT_FONT, HORIZ_DIR, 2); outtextxy(WIDTH - 200, HEIGHT / 2 - 90, (char*)"GATE OPEN!"); }
            else { setcolor(RED); setfillstyle(SOLID_FILL, RED); bar(WIDTH - 20, 0, WIDTH, HEIGHT); }

            updateVFX();
            drawStickman((int)playerX, (int)playerY, GREEN);
            for (auto& e : enemies) if (e.active) drawStickman((int)e.x, (int)e.y, BLACK);
            drawDashUI();

            // Controls
            if (!isDashing && playerX >= 60) {
                if (GetAsyncKeyState('W') & 0x8000 && playerY > 40) playerY -= playerSpeed;
                if (GetAsyncKeyState('S') & 0x8000 && playerY < HEIGHT - 50) playerY += playerSpeed;
                if (GetAsyncKeyState('A') & 0x8000 && playerX > 40) playerX -= playerSpeed;
                if (GetAsyncKeyState('D') & 0x8000 && playerX < WIDTH - 40) playerX += playerSpeed;
            }

            if (ismouseclick(WM_LBUTTONDOWN) && !isDashing && !isCooldown) {
                int mx, my; getmouseclick(WM_LBUTTONDOWN, mx, my);
                float dx = mx - playerX, dy = my - playerY;
                float dist = sqrt(dx*dx + dy*dy);
                if (dist > 0) {
                    isDashing = true; dashDist = 200; dashX = dx / dist; dashY = dy / dist;
                    dashCount--; if (dashCount == 0) { isCooldown = true; cooldownStartTime = clock(); }
                }
            }

            if (isDashing) { playerX += dashX * dashSpeed; playerY += dashY * dashSpeed; dashDist -= dashSpeed; if (dashDist <= 0) isDashing = false; }

            for (auto& e : enemies) if (e.active) {
                float edx = playerX - e.x, edy = playerY - e.y; float edist = sqrt(edx*edx + edy*edy);
                if (edist > 0) { e.x += (edx / edist) * e.speed; e.y += (edy / edist) * e.speed; }
                if (edist < 35) gameRunning = false; 
            }

            if (rightGateOpen && playerX > WIDTH - 40 && abs(playerY - HEIGHT/2) < 60) levelWon = true;
            page = 1 - page; delay(15);
        }

        if (!showEndMenu(levelWon)) break; // If user clicks Quit, exit main loop
    }

    closegraph();
    return 0;
}