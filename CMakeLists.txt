cmake_minimum_required(VERSION 3.11)
project(DashmanEscape LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 11)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT WIN32)
  message(FATAL_ERROR
    "Dashman Escape's native build needs Windows (WinBGIm is a Win32 library).\n"
    "On Linux/macOS either cross-compile with  -DCMAKE_TOOLCHAIN_FILE=cmake/mingw-w64-x86_64.cmake\n"
    "or just play the browser version in docs/index.html.")
endif()

add_subdirectory(libbgi)

add_executable(dashman game/dashman.cpp)
target_link_libraries(dashman PRIVATE bgi)
# Static runtime so the .exe runs on a machine without MinGW installed, and
# -mwindows so no console window opens behind the game.
target_link_options(dashman PRIVATE -static -static-libgcc -static-libstdc++ -mwindows)
