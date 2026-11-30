add_library(bgi STATIC
        src/drawing.cxx
        src/misc.cxx
        src/mouse.cxx
        src/palette.cxx
        src/text.cxx
        src/winbgi.cxx
        src/winthread.cxx
        src/dibutil.cxx
        src/file.cxx)

# Programs include <graphics.h> / <winbgim.h>, which live in include/bgi.
target_include_directories(bgi
        PUBLIC include/bgi
        PRIVATE src)

# The library is old C++ that relies on lenient GCC behaviour.
target_compile_options(bgi PRIVATE -fpermissive -Wno-narrowing -Wwrite-strings -w)

target_link_libraries(bgi
        PUBLIC gdiplus comdlg32 gdi32 uuid oleaut32 ole32)
