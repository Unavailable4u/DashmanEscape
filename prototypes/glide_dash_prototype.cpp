#include <graphics.h>
#include <math.h>
#include <vector>
#include <iostream>
#include <windows.h>

using namespace std;

// Window Settings
const int WIDTH = 1200;
const int HEIGHT = 700;

// Game Entities
struct Entity {
    float x, y;
};

// ASCII Art Strings
const char* pArt[] = { "  ⁔  ⁔  ", "( ^ _ ^ )", "  ¯¯¯¯¯  " };
const char* eArt[] = { "  /\\_/\\  ", "( o ‿ o )", "  ¯¯¯¯¯¯ " };

// Global State
float px = 200, py = 350;
float tx = 0, ty = 0;
bool isDashing = false;
float dashRemaining = 0;
float dashSpeed = 15.0f; // Pixels per frame during dash

vector<Entity> enemies;

void drawFace(int x, int y, const char* art[], int color) {
    setcolor(color);
    settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 2); // Make the characters look thick and nice
    for (int i = 0; i < 3; i++) {
        outtextxy(x, y + (i * 20), (char*)art[i]);
    }
}

void setupEnemies() {
    for (int i = 0; i < 5; i++) {
        enemies.push_back({ (float)(WIDTH + (rand() % 400)), (float)(rand() % (HEIGHT - 60)) });
    }
}

int main() {
    // 1. Initialize Window
    initwindow(WIDTH, HEIGHT, "RUET Face-Off: Glide Dash");
    setupEnemies();

    int page = 0; // Current page for double buffering

    while (true) {
        // --- DOUBLE BUFFERING: Draw on hidden page, then flip ---
        setactivepage(page);
        setvisualpage(1 - page);
        cleardevice();

        // 2. Draw Background Grid of '0'
        setcolor(DARKGRAY);
        settextstyle(DEFAULT_FONT, HORIZ_DIR, 1);
        for (int i = 0; i < WIDTH; i += 60) {
            for (int j = 0; j < HEIGHT; j += 60) {
                outtextxy(i, j, (char*)"0");
            }
        }

        // 3. Draw Player and Enemies
        drawFace((int)px, (int)py, pArt, CYAN);
        for (auto& e : enemies) {
            drawFace((int)e.x, (int)e.y, eArt, RED);
        }

        // 4. Input: Normal Movement (WASD)
        if (!isDashing) {
            if (GetAsyncKeyState('W') & 0x8000 && py > 0) py -= 8;
            if (GetAsyncKeyState('S') & 0x8000 && py < HEIGHT - 60) py += 8;
            if (GetAsyncKeyState('A') & 0x8000 && px > 0) px -= 8;
            if (GetAsyncKeyState('D') & 0x8000 && px < WIDTH - 100) px += 8;
        }

        // 5. Input: Mouse Dash
        if (ismouseclick(WM_LBUTTONDOWN)) {
            int mx, my;
            getmouseclick(WM_LBUTTONDOWN, mx, my);
            if (!isDashing) {
                float dx = mx - px;
                float dy = my - py;
                float distance = sqrt(dx * dx + dy * dy);

                if (distance > 0) {
                    isDashing = true;
                    dashRemaining = 250.0f; // Dash exactly 250 pixels
                    tx = dx / distance;
                    ty = dy / distance;
                }
            }
        }

        // 6. Logic: Smooth Dashing
        if (isDashing) {
            if (dashRemaining > 0) {
                px += tx * dashSpeed;
                py += ty * dashSpeed;
                dashRemaining -= dashSpeed;
            } else {
                isDashing = false;
            }
        }

        // 7. Logic: Enemy AI and Collision
        for (auto& e : enemies) {
            e.x -= 6.0f; // Enemies move left
            if (e.x < -100) {
                e.x = WIDTH + 50;
                e.y = rand() % (HEIGHT - 60);
            }

            // Simple Collision Check (AABB)
            if (px < e.x + 80 && px + 80 > e.x && py < e.y + 50 && py + 50 > e.y) {
                setcolor(WHITE);
                settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 5);
                outtextxy(WIDTH / 2 - 150, HEIGHT / 2, (char*)"GAME OVER");
                setvisualpage(page); // Show the final frame
                delay(3000);
                return 0;
            }
        }

        // 8. Update Frame
        page = 1 - page;
        delay(15); // Roughly 60 FPS

        if (GetAsyncKeyState(VK_ESCAPE)) break;
    }

    closegraph();
    return 0;
}
// #include <graphics.h>
// #include <math.h>
// #include <vector>
// #include <iostream>
// #include <time.h>

// using namespace std;

// // Screen Constants
// const int WIDTH = 1000;
// const int HEIGHT = 600;

// struct Entity {
//     float x, y;
// };

// // --- Game Variables ---
// float playerX = 100, playerY = 300;
// float targetX = 0, targetY = 0;
// float dashSpeed = 12.0f;           // Speed in pixels
// bool isDashing = false;
// float dashDistanceRemaining = 0;

// bool gameRunning = true;
// int score = 0;
// vector<Entity> enemies;

// // --- Image Generation Functions ---

// void drawPlayer(int x, int y) {
//     // Body
//     setcolor(CYAN);
//     setfillstyle(SOLID_FILL, CYAN);
//     fillellipse(x, y, 20, 15);
    
//     // Eyes
//     setcolor(WHITE);
//     setfillstyle(SOLID_FILL, WHITE);
//     fillellipse(x + 8, y - 5, 4, 4);
//     fillellipse(x - 8, y - 5, 4, 4);
    
//     // Detail
//     setcolor(BLUE);
//     line(x - 10, y + 5, x + 10, y + 5);
// }

// void drawEnemy(int x, int y) {
//     // Spiky Body
//     setcolor(RED);
//     setfillstyle(SOLID_FILL, RED);
//     int points[] = {x, y-20, x+15, y, x, y+20, x-15, y, x, y-20};
//     fillpoly(5, points);
    
//     // Core
//     setcolor(YELLOW);
//     setfillstyle(SOLID_FILL, YELLOW);
//     fillellipse(x, y, 5, 5);
// }

// void setup() {
//     srand(time(0));
//     for (int i = 0; i < 6; i++) {
//         enemies.push_back({ (float)(WIDTH + rand() % 400), (float)(rand() % HEIGHT) });
//     }
// }

// int main() {
//     // Initialize Graphics Window
//     initwindow(WIDTH, HEIGHT, "Glide Dash - Graphics Edition");
//     setup();

//     int page = 0; // For Double Buffering (Flicker Free)

//     while (gameRunning) {
//         // Double Buffering Setup
//         setactivepage(page);
//         setvisualpage(1 - page);
//         cleardevice();

//         // --- Drawing ---
//         // Background Grid
//         setcolor(DARKGRAY);
//         for (int i = 0; i < WIDTH; i += 50) {
//             for (int j = 0; j < HEIGHT; j += 50) {
//                 outtextxy(i, j, (char*)" ");
//             }
//         }

//         drawPlayer((int)playerX, (int)playerY);
//         for (auto& e : enemies) {
//             drawEnemy((int)e.x, (int)e.y);
//         }

//         // --- Input ---
//         // WASD Movement
//         if (!isDashing) {
//             if (GetAsyncKeyState('W') & 0x8000 && playerY > 20) playerY -= 7;
//             if (GetAsyncKeyState('S') & 0x8000 && playerY < HEIGHT - 20) playerY += 7;
//             if (GetAsyncKeyState('A') & 0x8000 && playerX > 20) playerX -= 7;
//             if (GetAsyncKeyState('D') & 0x8000 && playerX < WIDTH - 20) playerX += 7;
//         }

//         // Mouse Click Dash
//         if (ismouseclick(WM_LBUTTONDOWN)) {
//             int mx, my;
//             getmouseclick(WM_LBUTTONDOWN, mx, my);
//             if (!isDashing) {
//                 float dx = mx - playerX;
//                 float dy = my - playerY;
//                 float dist = sqrt(dx * dx + dy * dy);

//                 if (dist > 0) {
//                     isDashing = true;
//                     dashDistanceRemaining = 200.0f; // Dash 200 pixels
//                     targetX = dx / dist;
//                     targetY = dy / dist;
//                 }
//             }
//         }

//         // --- Logic ---
//         if (isDashing) {
//             if (dashDistanceRemaining > 0) {
//                 playerX += targetX * dashSpeed;
//                 playerY += targetY * dashSpeed;
//                 dashDistanceRemaining -= dashSpeed;
                
//                 // Boundaries
//                 if (playerX < 20) playerX = 20; if (playerX > WIDTH - 20) playerX = WIDTH - 20;
//                 if (playerY < 20) playerY = 20; if (playerY > HEIGHT - 20) playerY = HEIGHT - 20;
//             } else {
//                 isDashing = false;
//             }
//         }

//         // Enemy Movement and Collision
//         for (auto& e : enemies) {
//             e.x -= 5.0f;
//             if (e.x < -20) {
//                 e.x = WIDTH + 20;
//                 e.y = rand() % HEIGHT;
//                 score++;
//             }

//             // Simple Circle Collision Check
//             float distanceToEnemy = sqrt(pow(playerX - e.x, 2) + pow(playerY - e.y, 2));
//             if (distanceToEnemy < 30) {
//                 gameRunning = false;
//             }
//         }

//         // UI
//         setcolor(WHITE);
//         char scoreText[20];
//         sprintf(scoreText, "Score: %d", score);
//         outtextxy(10, 10, scoreText);

//         page = 1 - page; // Flip page
//         delay(15);
//     }

//     // Game Over Screen
//     setvisualpage(page);
//     setcolor(RED);
//     settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 5);
//     outtextxy(WIDTH / 2 - 150, HEIGHT / 2 - 50, (char*)"GAME OVER");
    
//     delay(3000);
//     closegraph();
//     return 0;
// }








// #include <graphics.h>
// #include <math.h>
// #include <vector>
// #include <iostream>
// #include <time.h>
// #include <stdio.h> // Needed for sprintf

// using namespace std;

// // Screen Constants
// const int WIDTH = 1000;
// const int HEIGHT = 600;

// struct Entity {
//     float x, y;
// };

// // --- Game Variables ---
// float playerX = 100, playerY = 300;
// float targetX = 0, targetY = 0;
// float dashSpeed = 12.0f;           
// bool isDashing = false;
// float dashDistanceRemaining = 0;

// bool gameRunning = true;
// int score = 0;
// vector<Entity> enemies;

// // --- Stickman Drawing Functions ---

// // Helper function to draw a generic stickman structure
// void drawStickman(int x, int y, int color) {
//     setcolor(color);
//     // Make lines thicker (3 pixels) for better visibility
//     setlinestyle(SOLID_LINE, 0, 3); 

//     // Head (centered above x,y) radius 10
//     circle(x, y - 25, 10);

//     // Torso (vertical line) length 30
//     line(x, y - 15, x, y + 15);

//     // Arms (angled downwards)
//     line(x, y - 10, x - 20, y + 10); // Left Arm
//     line(x, y - 10, x + 20, y + 10); // Right Arm

//     // Legs (angled downwards)
//     line(x, y + 15, x - 15, y + 40); // Left Leg
//     line(x, y + 15, x + 15, y + 40); // Right Leg

//     // Reset line style back to thin for other drawings (like text)
//     setlinestyle(SOLID_LINE, 0, 1);
// }

// void drawPlayer(int x, int y) {
//     // Draw Green Stickman for Player
//     drawStickman(x, y, GREEN);
// }

// void drawEnemy(int x, int y) {
//     // Draw Black Stickman for Enemy
//     drawStickman(x, y, BLACK);
// }

// void setup() {
//     srand(time(0));
//     for (int i = 0; i < 6; i++) {
//         enemies.push_back({ (float)(WIDTH + rand() % 400), (float)(rand() % (HEIGHT-50) + 50) });
//     }
// }

// int main() {
//     // Initialize Graphics Window
//     initwindow(WIDTH, HEIGHT, "Stickman Glide Dash");
//     setup();

//     int page = 0; // For Double Buffering

//     while (gameRunning) {
//         setactivepage(page);
//         setvisualpage(1 - page);
        
//         // Set background to LIGHTGRAY so BLACK enemies are visible
//         setbkcolor(LIGHTGRAY); 
//         cleardevice();

//         // --- Drawing ---
//         // Background Grid (White '0's look good on grey)
//         setcolor(WHITE);
//         setbkcolor(LIGHTGRAY); // Ensure text background matches
//         // for (int i = 0; i < WIDTH; i += 50) {
//         //     for (int j = 0; j < HEIGHT; j += 50) {
//         //         outtextxy(i, j, (char*)"0");
//         //     }
//         // }

//         drawPlayer((int)playerX, (int)playerY);
//         for (auto& e : enemies) {
//             drawEnemy((int)e.x, (int)e.y);
//         }

//         // --- Input ---
//         if (!isDashing) {
//             // Adjust movement limits based on stickman size
//             if (GetAsyncKeyState('W') & 0x8000 && playerY > 40) playerY -= 7;
//             if (GetAsyncKeyState('S') & 0x8000 && playerY < HEIGHT - 50) playerY += 7;
//             if (GetAsyncKeyState('A') & 0x8000 && playerX > 30) playerX -= 7;
//             if (GetAsyncKeyState('D') & 0x8000 && playerX < WIDTH - 30) playerX += 7;
//         }

//         if (ismouseclick(WM_LBUTTONDOWN)) {
//             int mx, my;
//             getmouseclick(WM_LBUTTONDOWN, mx, my);
//             if (!isDashing) {
//                 float dx = mx - playerX;
//                 float dy = my - playerY;
//                 float dist = sqrt(dx * dx + dy * dy);

//                 if (dist > 0) {
//                     isDashing = true;
//                     dashDistanceRemaining = 200.0f; 
//                     targetX = dx / dist;
//                     targetY = dy / dist;
//                 }
//             }
//         }

//         // --- Logic ---
//         if (isDashing) {
//             if (dashDistanceRemaining > 0) {
//                 playerX += targetX * dashSpeed;
//                 playerY += targetY * dashSpeed;
//                 dashDistanceRemaining -= dashSpeed;
                
//                 // Boundaries updated for stickman size
//                 if (playerX < 30) playerX = 30; if (playerX > WIDTH - 30) playerX = WIDTH - 30;
//                 if (playerY < 40) playerY = 40; if (playerY > HEIGHT - 50) playerY = HEIGHT - 50;
//             } else {
//                 isDashing = false;
//             }
//         }

//         for (auto& e : enemies) {
//             e.x -= 5.0f;
//             if (e.x < -50) {
//                 e.x = WIDTH + 20;
//                 e.y = rand() % (HEIGHT - 100) + 50;
//                 score++;
//             }

//             // Collision: Increased radius slightly because stickmen are taller
//             float distanceToEnemy = sqrt(pow(playerX - e.x, 2) + pow(playerY - e.y, 2));
//             if (distanceToEnemy < 40) { 
//                 gameRunning = false;
//             }
//         }

//         // UI
//         setcolor(BLACK); // Score color
//         setbkcolor(LIGHTGRAY);
//         char scoreText[30];
//         sprintf(scoreText, "Score: %d", score);
//         outtextxy(20, 20, scoreText);

//         page = 1 - page; // Flip page
//         delay(15);
//     }

//     // Game Over Screen
//     setvisualpage(page);
//     setbkcolor(LIGHTGRAY);
//     cleardevice();
//     setcolor(RED);
//     settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 5);
//     outtextxy(WIDTH / 2 - 180, HEIGHT / 2 - 50, (char*)"GAME OVER");
//     char finalScore[30];
//     sprintf(finalScore, "Final Score: %d", score);
//     settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 3);
//     outtextxy(WIDTH / 2 - 120, HEIGHT / 2 + 20, finalScore);
    
//     delay(3000);
//     closegraph();
//     return 0;
// }



//chasing player at the middle
// #include <graphics.h>
// #include <math.h>
// #include <vector>
// #include <iostream>
// #include <time.h>
// #include <stdio.h>

// using namespace std;

// const int WIDTH = 1000;
// const int HEIGHT = 700;

// struct Entity {
//     float x, y;
//     float speed;
// };

// // --- Game Variables ---
// float playerX = 500, playerY = 350; // Start in center
// float targetX = 0, targetY = 0;
// float dashSpeed = 15.0f;           
// bool isDashing = false;
// float dashDistanceRemaining = 0;

// bool gameRunning = true;
// int score = 0;
// float enemySpeed = 1.8f; // Speed at which enemies chase you
// vector<Entity> enemies;

// void drawStickman(int x, int y, int color) {
//     setcolor(color);
//     setlinestyle(SOLID_LINE, 0, 3); 
//     circle(x, y - 25, 10);        // Head
//     line(x, y - 15, x, y + 15);   // Torso
//     line(x, y - 10, x - 20, y + 10); // Left Arm
//     line(x, y - 10, x + 20, y + 10); // Right Arm
//     line(x, y + 15, x - 15, y + 40); // Left Leg
//     line(x, y + 15, x + 15, y + 40); // Right Leg
//     setlinestyle(SOLID_LINE, 0, 1);
// }

// void setup() {
//     srand(time(0));
//     // Spawn enemies at the corners of the screen
//     enemies.push_back({0, 0, enemySpeed});
//     enemies.push_back({WIDTH, 0, enemySpeed});
//     enemies.push_back({0, HEIGHT, enemySpeed});
//     enemies.push_back({WIDTH, HEIGHT, enemySpeed});
// }

// int main() {
//     initwindow(WIDTH, HEIGHT, "Stickman Survival: Homing Enemies");
//     setup();

//     int page = 0;
//     clock_t lastScoreTime = clock();

//     while (gameRunning) {
//         setactivepage(page);
//         setvisualpage(1 - page);
//         setbkcolor(LIGHTGRAY); 
//         cleardevice();

//         // 1. Background Grid
//         setcolor(WHITE);
//         for (int i = 0; i < WIDTH; i += 60) {
//             for (int j = 0; j < HEIGHT; j += 60) outtextxy(i, j, (char*)"0");
//         }

//         // 2. Draw Entities
//         drawStickman((int)playerX, (int)playerY, GREEN);
//         for (auto& e : enemies) drawStickman((int)e.x, (int)e.y, BLACK);

//         // 3. Player Input (WASD)
//         if (!isDashing) {
//             if (GetAsyncKeyState('W') & 0x8000 && playerY > 40) playerY -= 6;
//             if (GetAsyncKeyState('S') & 0x8000 && playerY < HEIGHT - 50) playerY += 6;
//             if (GetAsyncKeyState('A') & 0x8000 && playerX > 30) playerX -= 6;
//             if (GetAsyncKeyState('D') & 0x8000 && playerX < WIDTH - 30) playerX += 6;
//         }

//         // 4. Player Input (Mouse Dash)
//         if (ismouseclick(WM_LBUTTONDOWN)) {
//             int mx, my;
//             getmouseclick(WM_LBUTTONDOWN, mx, my);
//             if (!isDashing) {
//                 float dx = mx - playerX;
//                 float dy = my - playerY;
//                 float dist = sqrt(dx * dx + dy * dy);
//                 if (dist > 0) {
//                     isDashing = true;
//                     dashDistanceRemaining = 180.0f; 
//                     targetX = dx / dist;
//                     targetY = dy / dist;
//                 }
//             }
//         }

//         // 5. Dash Logic
//         if (isDashing) {
//             if (dashDistanceRemaining > 0) {
//                 playerX += targetX * dashSpeed;
//                 playerY += targetY * dashSpeed;
//                 dashDistanceRemaining -= dashSpeed;
//                 if (playerX < 30) playerX = 30; if (playerX > WIDTH - 30) playerX = WIDTH - 30;
//                 if (playerY < 40) playerY = 40; if (playerY > HEIGHT - 50) playerY = HEIGHT - 50;
//             } else isDashing = false;
//         }

//         // 6. Enemy Homing Logic & Collision
//         for (auto& e : enemies) {
//             // Calculate direction toward player
//             float edx = playerX - e.x;
//             float edy = playerY - e.y;
//             float edist = sqrt(edx * edx + edy * edy);

//             if (edist > 0) {
//                 e.x += (edx / edist) * e.speed;
//                 e.y += (edy / edist) * e.speed;
//             }

//             // Collision check
//             if (edist < 35) gameRunning = false;
//         }

//         // 7. Scoring (Points for time survived)
//         if ((clock() - lastScoreTime) / CLOCKS_PER_SEC >= 1) {
//             score++;
//             lastScoreTime = clock();
//             // Twist: Every 10 points, enemies get slightly faster!
//             if (score % 10 == 0) for(auto &e : enemies) e.speed += 0.2f;
//         }

//         setcolor(BLACK);
//         char scoreText[30];
//         sprintf(scoreText, "Survival Time: %ds", score);
//         outtextxy(20, 20, scoreText);

//         page = 1 - page;
//         delay(15);
//         if (GetAsyncKeyState(VK_ESCAPE)) break;
//     }

//     // Game Over
//     setvisualpage(page);
//     setcolor(RED);
//     settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 6);
//     outtextxy(WIDTH / 2 - 200, HEIGHT / 2 - 50, (char*)"BUSTED!");
//     delay(3000);
//     closegraph();
//     return 0;
// }





//gate logic
// #include <graphics.h>
// #include <math.h>
// #include <vector>
// #include <time.h>
// #include <stdio.h>

// using namespace std;

// const int WIDTH = 1100;
// const int HEIGHT = 650;

// struct Entity {
//     float x, y;
//     float speed;
//     bool active;
// };

// // --- Game Variables ---
// float playerX = -50, playerY = HEIGHT / 2; // Start outside left
// bool gameRunning = true;
// bool levelWon = false;
// int score = 0;

// vector<Entity> enemies;
// float dashX = 0, dashY = 0;
// float dashSpeed = 16.0f;
// bool isDashing = false;
// float dashDist = 0;

// // Timer Variables
// clock_t startTime;
// bool rightGateOpen = false;

// void drawStickman(int x, int y, int color) {
//     if (x < 0 || x > WIDTH) return;
//     setcolor(color);
//     setlinestyle(SOLID_LINE, 0, 3);
//     circle(x, y - 25, 10);
//     line(x, y - 15, x, y + 15);
//     line(x, y - 10, x - 18, y + 8);
//     line(x, y - 10, x + 18, y + 8);
//     line(x, y + 15, x - 12, y + 35);
//     line(x, y + 15, x + 12, y + 35);
//     setlinestyle(SOLID_LINE, 0, 1);
// }

// void setup() {
//     srand(time(0));
//     startTime = clock();
//     for (int i = 0; i < 6; i++) {
//         // Enemies wait off-screen to the right
//         enemies.push_back({ (float)(WIDTH + 50), (float)(rand() % (HEIGHT - 100) + 50), 2.2f, false });
//     }
// }

// int main() {
//     initwindow(WIDTH, HEIGHT, "Stickman Escape: The Timed Gate");
//     setup();

//     int page = 0;
//     while (gameRunning && !levelWon) {
//         setactivepage(page);
//         setvisualpage(1 - page);
//         setbkcolor(LIGHTGRAY);
//         cleardevice();

//         // 1. Logic: Timers
//         double elapsed = (double)(clock() - startTime) / CLOCKS_PER_SEC;
//         int cycle = (int)elapsed % 8; // 5s closed + 3s open = 8s cycle
//         rightGateOpen = (cycle >= 5);

//         // 2. Logic: Entrance & Enemy Spawning
//         if (playerX < 60) playerX += 4; // Auto-entry
        
//         // Release one enemy every 2 seconds until all 6 are out
//         for (int i = 0; i < 6; i++) {
//             if (!enemies[i].active && elapsed > (i * 2.0)) {
//                 enemies[i].active = true;
//                 enemies[i].x = WIDTH - 20; // Enter from right door
//             }
//         }

//         // 3. Drawing: Environment (Doors/Gates)
//         setcolor(BLACK);
//         setfillstyle(SOLID_FILL, DARKGRAY);
//         // Left Door (Closed behind player)
//         bar(0, 0, 20, HEIGHT); 
        
//         // Right Gate
//         if (rightGateOpen) {
//             setcolor(GREEN);
//             rectangle(WIDTH - 20, HEIGHT / 2 - 60, WIDTH, HEIGHT / 2 + 60);
//             outtextxy(WIDTH - 150, HEIGHT / 2 - 80, (char*)"GATE OPEN! RUN!");
//         } else {
//             setcolor(RED);
//             setfillstyle(SOLID_FILL, RED);
//             bar(WIDTH - 20, 0, WIDTH, HEIGHT);
//             outtextxy(WIDTH - 150, HEIGHT / 2 - 80, (char*)"GATE CLOSED");
//         }

//         // 4. Drawing: Entities
//         drawStickman((int)playerX, (int)playerY, GREEN);
//         for (auto& e : enemies) {
//             if (e.active) drawStickman((int)e.x, (int)e.y, BLACK);
//         }

//         // 5. Input: Movement & Dash
//         if (!isDashing && playerX >= 60) {
//             if (GetAsyncKeyState('W') & 0x8000 && playerY > 40) playerY -= 7;
//             if (GetAsyncKeyState('S') & 0x8000 && playerY < HEIGHT - 50) playerY += 7;
//             if (GetAsyncKeyState('A') & 0x8000 && playerX > 40) playerX -= 7;
//             if (GetAsyncKeyState('D') & 0x8000 && playerX < WIDTH - 40) playerX += 7;
//         }

//         if (ismouseclick(WM_LBUTTONDOWN) && !isDashing) {
//             int mx, my; getmouseclick(WM_LBUTTONDOWN, mx, my);
//             float dx = mx - playerX, dy = my - playerY;
//             float dist = sqrt(dx*dx + dy*dy);
//             if (dist > 0) {
//                 isDashing = true; dashDist = 200;
//                 dashX = dx / dist; dashY = dy / dist;
//             }
//         }

//         // 6. Logic: Dash & Enemy Homing
//         if (isDashing) {
//             playerX += dashX * dashSpeed;
//             playerY += dashY * dashSpeed;
//             dashDist -= dashSpeed;
//             if (dashDist <= 0) isDashing = false;
//         }

//         for (auto& e : enemies) {
//             if (e.active) {
//                 float edx = playerX - e.x, edy = playerY - e.y;
//                 float edist = sqrt(edx*edx + edy*edy);
//                 if (edist > 0) {
//                     e.x += (edx / edist) * e.speed;
//                     e.y += (edy / edist) * e.speed;
//                 }
//                 if (edist < 35) gameRunning = false; // Collision
//             }
//         }

//         // 7. Win Condition
//         if (rightGateOpen && playerX > WIDTH - 40 && abs(playerY - HEIGHT/2) < 60) {
//             levelWon = true;
//         }

//         page = 1 - page;
//         delay(15);
//     }

//     // End Screen
//     setvisualpage(page);
//     cleardevice();
//     settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 5);
//     if (levelWon) {
//         setcolor(GREEN); outtextxy(WIDTH/2 - 200, HEIGHT/2, (char*)"ESCAPE SUCCESS!");
//     } else {
//         setcolor(RED); outtextxy(WIDTH/2 - 200, HEIGHT/2, (char*)"YOU WERE CAUGHT!");
//     }
//     delay(3000);
//     closegraph();
//     return 0;
// }





// #include <graphics.h>
// #include <math.h>
// #include <vector>
// #include <deque>
// #include <time.h>
// #include <stdio.h>

// using namespace std;

// const int WIDTH = 1100;
// const int HEIGHT = 650;

// // --- Structures ---
// struct Entity { float x, y, speed; bool active; };
// struct Particle { float x, y, dx, dy; int radius, life; };
// struct Pos { int x, y; };

// // --- Game Variables ---
// float playerX = -50, playerY = HEIGHT / 2;
// float playerSpeed = 5.5f;
// bool gameRunning = true, levelWon = false;

// // Dash and Cooldown Variables
// int dashCount = 3;
// bool isCooldown = false;
// clock_t cooldownStartTime;
// const double COOLDOWN_LIMIT = 4.0; 

// vector<Entity> enemies;
// float dashX = 0, dashY = 0, dashSpeed = 16.0f, dashDist = 0;
// bool isDashing = false;

// vector<Particle> smokeParticles;
// deque<Pos> blueTrail;
// const int MAX_TRAIL_LENGTH = 5;
// clock_t startTime;
// bool rightGateOpen = false;

// // --- UI Drawing Function ---
// void drawDashUI() {
//     int uiX = WIDTH - 80;
//     int uiY = HEIGHT - 80;
//     int radius = 35;

//     // 1. Draw the Bordered Circle
//     setcolor(RED);
//     setlinestyle(SOLID_LINE, 0, 3);
//     circle(uiX, uiY, radius);
    
//     // Fill with Cyan
//     setfillstyle(SOLID_FILL, CYAN);
//     floodfill(uiX, uiY, RED);

//     if (!isCooldown) {
//         // --- ACTIVE STATE: Show Arrow and "3" ---
//         setcolor(BLUE);
//         setlinestyle(SOLID_LINE, 0, 4);
//         line(uiX - 15, uiY, uiX + 15, uiY); 
//         line(uiX + 5, uiY - 10, uiX + 15, uiY); 
//         line(uiX + 5, uiY + 10, uiX + 15, uiY); 

//         setcolor(BLACK);
//         setbkcolor(CYAN);
//         settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 2);
//         char countStr[5];
//         sprintf(countStr, "%d", dashCount);
//         outtextxy(uiX + 18, uiY + 12, countStr); // Positioned as subscript
//     } else {
//         // --- COOLDOWN STATE: Show Countdown (4, 3, 2, 1) ---
//         double cdElapsed = (double)(clock() - cooldownStartTime) / CLOCKS_PER_SEC;
//         int secondsLeft = (int)ceil(COOLDOWN_LIMIT - cdElapsed);
        
//         if (secondsLeft > 0) {
//             setcolor(RED);
//             setbkcolor(CYAN);
//             settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 4); // Larger font for the countdown
//             char timerStr[5];
//             sprintf(timerStr, "%d", secondsLeft);
//             // Center the number in the circle
//             outtextxy(uiX - 10, uiY - 15, timerStr);
//         }
//     }
//     setlinestyle(SOLID_LINE, 0, 1); 
// }

// // --- VFX & Drawing ---
// void drawStickman(int x, int y, int color, int thickness = 3) {
//     if (x < -20 || x > WIDTH + 20) return;
//     setcolor(color); setlinestyle(SOLID_LINE, 0, thickness);
//     circle(x, y - 25, 10); line(x, y - 15, x, y + 15);
//     line(x, y - 10, x - 18, y + 8); line(x, y - 10, x + 18, y + 8);
//     line(x, y + 15, x - 12, y + 35); line(x, y + 15, x + 12, y + 35);
//     setlinestyle(SOLID_LINE, 0, 1);
// }

// void spawnSmoke(float x, float y) {
//     for(int i=0; i<3; i++) smokeParticles.push_back({ x + (rand()%20 - 10), y + 15 + (rand()%10), (float)(rand()%10 - 5) / 10.0f, (float)(rand()%10 - 5) / 10.0f, rand()%5 + 3, 20 + rand()%10 });
// }

// void updateVFX() {
//     for (int i = smokeParticles.size() - 1; i >= 0; i--) {
//         smokeParticles[i].x += smokeParticles[i].dx; smokeParticles[i].y += smokeParticles[i].dy;
//         smokeParticles[i].life--; if(smokeParticles[i].life % 5 == 0) smokeParticles[i].radius++;
//         if (smokeParticles[i].life > 0) { 
//             setcolor(DARKGRAY); setfillstyle(SOLID_FILL, DARKGRAY); 
//             fillellipse((int)smokeParticles[i].x, (int)smokeParticles[i].y, smokeParticles[i].radius, smokeParticles[i].radius/2); 
//         }
//         else smokeParticles.erase(smokeParticles.begin() + i);
//     }
//     blueTrail.push_front({(int)playerX, (int)playerY});
//     if (blueTrail.size() > MAX_TRAIL_LENGTH) blueTrail.pop_back();
//     if(isDashing) for (auto p : blueTrail) drawStickman(p.x, p.y, BLUE, 1);
// }

// void setup() {
//     srand(time(0)); startTime = clock();
//     for (int i = 0; i < 6; i++) enemies.push_back({ (float)(WIDTH + 50), (float)(rand() % (HEIGHT - 100) + 50), 2.2f, false });
// }

// int main() {
//     initwindow(WIDTH, HEIGHT, "Stickman Arena: Dash Timer");
//     setup();
//     int page = 0;

//     while (gameRunning && !levelWon) {
//         setactivepage(page); setvisualpage(1 - page);
//         setbkcolor(LIGHTGRAY); cleardevice();

//         double elapsed = (double)(clock() - startTime) / CLOCKS_PER_SEC;
//         rightGateOpen = ((int)elapsed % 8 >= 5);

//         // --- Cooldown Logic ---
//         if (isCooldown) {
//             double cdElapsed = (double)(clock() - cooldownStartTime) / CLOCKS_PER_SEC;
//             if (cdElapsed >= COOLDOWN_LIMIT) {
//                 isCooldown = false;
//                 dashCount = 3; 
//             }
//         }

//         if (playerX < 60) playerX += playerSpeed; 
//         for (int i = 0; i < 6; i++) if (!enemies[i].active && elapsed > (i * 2.0)) { enemies[i].active = true; enemies[i].x = WIDTH - 20; }

//         // Environment
//         setcolor(BLACK); setfillstyle(SOLID_FILL, DARKGRAY); bar(0, 0, 20, HEIGHT); 
//         if (rightGateOpen) { 
//             setcolor(GREEN); rectangle(WIDTH - 20, HEIGHT / 2 - 60, WIDTH, HEIGHT / 2 + 60); 
//             settextstyle(DEFAULT_FONT, HORIZ_DIR, 2); outtextxy(WIDTH - 200, HEIGHT / 2 - 90, (char*)"GATE OPEN!");
//         } else { 
//             setcolor(RED); setfillstyle(SOLID_FILL, RED); bar(WIDTH - 20, 0, WIDTH, HEIGHT); 
//         }

//         updateVFX();
//         if(isDashing) spawnSmoke(playerX, playerY + 30);
//         drawStickman((int)playerX, (int)playerY, GREEN);
//         for (auto& e : enemies) if (e.active) drawStickman((int)e.x, (int)e.y, BLACK);

//         drawDashUI();

//         // --- Input ---
//         if (!isDashing && playerX >= 60) {
//             if (GetAsyncKeyState('W') & 0x8000 && playerY > 40) playerY -= playerSpeed;
//             if (GetAsyncKeyState('S') & 0x8000 && playerY < HEIGHT - 50) playerY += playerSpeed;
//             if (GetAsyncKeyState('A') & 0x8000 && playerX > 40) playerX -= playerSpeed;
//             if (GetAsyncKeyState('D') & 0x8000 && playerX < WIDTH - 40) playerX += playerSpeed;
//         }

//         if (ismouseclick(WM_LBUTTONDOWN) && !isDashing && !isCooldown) {
//             int mx, my; getmouseclick(WM_LBUTTONDOWN, mx, my);
//             float dx = mx - playerX, dy = my - playerY;
//             float dist = sqrt(dx*dx + dy*dy);
//             if (dist > 0) {
//                 isDashing = true; dashDist = 200;
//                 dashX = dx / dist; dashY = dy / dist;
//                 dashCount--;
//                 if (dashCount == 0) { isCooldown = true; cooldownStartTime = clock(); }
//             }
//         }

//         if (isDashing) {
//             playerX += dashX * dashSpeed; playerY += dashY * dashSpeed;
//             dashDist -= dashSpeed; if (dashDist <= 0) isDashing = false;
//         }

//         for (auto& e : enemies) if (e.active) {
//             float edx = playerX - e.x, edy = playerY - e.y; float edist = sqrt(edx*edx + edy*edy);
//             if (edist > 0) { e.x += (edx / edist) * e.speed; e.y += (edy / edist) * e.speed; }
//             if (edist < 35) gameRunning = false; 
//         }

//         if (rightGateOpen && playerX > WIDTH - 40 && abs(playerY - HEIGHT/2) < 60) levelWon = true;

//         page = 1 - page; delay(15);
//     }

//     setvisualpage(page); cleardevice();
//     settextstyle(SANS_SERIF_FONT, HORIZ_DIR, 5);
//     if (levelWon) { setcolor(GREEN); outtextxy(WIDTH/2 - 200, HEIGHT/2, (char*)"ESCAPE SUCCESS!"); }
//     else { setcolor(RED); outtextxy(WIDTH/2 - 200, HEIGHT/2, (char*)"YOU WERE CAUGHT!"); }
//     delay(3000); closegraph(); return 0;
// }


